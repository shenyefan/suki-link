import '@tanstack/react-start/server-only'
import { normalizeSlug } from '../../features/links/slug'
import { z } from 'zod'
import type { Platform } from '../platform/types'
import { report } from './series'
import type { Window, Tops, Point } from './series'

type Credentials = {
  token: string
  secretId: string
  zoneId: string
  region: string
}
function linkKey(key: string) {
  return (
    (URL.parse(key)?.pathname ?? key)
      .split('?')[0]
      ?.replace(/^\//, '')
      .toLowerCase() ?? ''
  )
}
function rankLinks(top: Tops) {
  if (!top.links) return
  const counts = new Map<string, number>()
  for (const { key, count } of top.links) {
    const slug = normalizeSlug(key)
    if (slug) counts.set(slug, (counts.get(slug) ?? 0) + count)
  }
  top.links = Array.from(counts, ([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
    .slice(0, 100)
}
export async function cloudflareReport(
  time: Window,
  host: string,
  credentials: Credentials,
  slug?: string,
) {
  const fields: Record<string, string> = {
    series: time.hourly ? 'datetimeHour' : 'date',
    country: 'clientCountryName',
    referrer: 'clientRefererHost',
    device: 'clientDeviceType',
    browser: 'userAgentBrowser',
    os: 'userAgentOS',
    ...(!slug ? { links: 'clientRequestPath' } : {}),
  }
  const groups = Object.entries(fields)
    .map(
      ([key, field]) =>
        key +
        ': httpRequestsAdaptiveGroups(limit: ' +
        (key === 'links' ? 100 : key === 'series' ? 30 : 10) +
        ', filter: $filter, orderBy: [count_DESC]) { count dimensions { key: ' +
        field +
        ' } }',
    )
    .join('\n')
  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + credentials.token,
    },
    body: JSON.stringify({
      query:
        'query Stats($zone: String!, $filter: ZoneHttpRequestsAdaptiveGroupsFilter_InputObject!) { viewer { zones(filter: {zoneTag: $zone}) { ' +
        groups +
        ' } } }',
      variables: {
        zone: credentials.zoneId,
        filter: {
          datetime_geq: time.start.toISOString(),
          datetime_leq: time.end.toISOString(),
          clientRequestHTTPHost: host,
          requestSource: 'eyeball',
          ...(slug ? { clientRequestPath: '/' + slug } : {}),
        },
      },
    }),
  })
  if (!response.ok) throw new Error('Cloudflare analytics')
  const row = z.object({
    count: z.number(),
    dimensions: z.object({ key: z.string().nullable() }),
  })
  const data = z
    .object({
      errors: z.array(z.unknown()).max(0).nullish(),
      data: z.object({
        viewer: z.object({
          zones: z.array(z.record(z.string(), z.array(row))).min(1),
        }),
      }),
    })
    .parse(await response.json())
  const zone = data.data.viewer.zones[0]
  const groupsByName: Tops = {}
  for (const key of Object.keys(fields)) {
    const values = zone?.[key]
    if (!values) throw new Error('Missing analytics group')
    groupsByName[key] = values.map((v) => ({
      key:
        key === 'links'
          ? linkKey(v.dimensions.key ?? '')
          : (v.dimensions.key ?? ''),
      count: v.count,
    }))
  }
  const { series, ...top } = groupsByName
  rankLinks(top)
  return report(time, series ?? [], top)
}

const timing = z.object({
  Data: z
    .array(
      z.object({
        TypeValue: z
          .array(
            z.object({
              MetricName: z.string(),
              Detail: z.array(
                z.object({ Timestamp: z.number(), Value: z.number() }),
              ),
            }),
          )
          .nullish(),
      }),
    )
    .nullable(),
})
const rankings = z.object({
  Data: z
    .array(
      z.object({
        DetailData: z.array(z.object({ Key: z.string(), Value: z.number() })),
      }),
    )
    .nullable(),
})
export async function edgeReport(
  source: Extract<Platform['analytics'], { kind: 'teo' }>,
  time: Window,
  host: string,
  c: Credentials,
  slug?: string,
) {
  const client = source.client(c.secretId, c.token, c.region)
  let zone = c.zoneId
  if (!zone || zone === 'default-pages-zone') {
    const zones = z
      .object({
        Zones: z.array(z.object({ ZoneId: z.string(), ZoneName: z.string() })),
      })
      .parse(await client.request('DescribeZones', { Limit: 100 }))
    zone =
      zones.Zones.find((v) => v.ZoneName === 'default-pages-zone')?.ZoneId ?? ''
    if (!zone) throw new Error('Missing Pages zone')
  }
  const filter = (Key: string, value: string) => ({
    Key,
    Operator: 'equals',
    Value: [value],
  })
  const params = {
    ZoneIds: [zone],
    StartTime: time.start.toISOString().slice(0, 19) + 'Z',
    EndTime: time.end.toISOString().slice(0, 19) + 'Z',
    Filters: [
      filter('domain', host),
      ...(slug ? [filter('url', '/' + slug)] : []),
    ],
  }
  const Interval = time.hourly ? 'hour' : 'day'
  const series = timing.parse(
    await client.request('DescribeTimingL7AnalysisData', {
      ...params,
      Interval,
      MetricNames: ['l7Flow_request', 'l7Flow_outFlux', 'l7Flow_outBandwidth'],
    }),
  )
  const points: Point[] = []
  for (const record of series.Data ?? [])
    for (const item of record.TypeValue ?? [])
      if (item.MetricName === 'l7Flow_request')
        for (const p of item.Detail)
          points.push({
            key: new Date(p.Timestamp * 1000).toISOString(),
            count: p.Value,
          })
  const top: Tops = {}
  const dimensions = {
    country: 'country',
    referrer: 'referers',
    device: 'ua_device',
    browser: 'ua_browser',
    os: 'ua_os',
    ...(!slug ? { links: 'url' } : {}),
  }
  const rankingsTask = Promise.allSettled(
    Object.entries(dimensions).map(async ([key, field]) => {
      const rows = rankings.parse(
        await client.request('DescribeTopL7AnalysisData', {
          ...params,
          MetricName: 'l7Flow_request_' + field,
        }),
      )
      top[key] = (rows.Data ?? [])
        .flatMap((row) =>
          row.DetailData.map((p) => ({
            key: key === 'links' ? linkKey(p.Key) : p.Key,
            count: p.Value,
          })),
        )
        .sort((a, b) => b.count - a.count)
        .slice(0, key === 'links' ? undefined : 10)
    }),
  )
  const extra: Record<string, string> = {}
  const optional = async (
    key: string,
    action: string,
    input: Record<string, unknown>,
    fields?: Record<string, string>,
  ) => {
    try {
      const response = z
        .object({
          Data: z.unknown().optional(),
          Result: z.unknown().optional(),
        })
        .parse(await client.request(action, input))
      const raw = response.Result ?? response.Data
      if (!fields) {
        extra[key] = JSON.stringify(raw ?? null)
        return
      }
      const obj = z
        .record(z.string(), z.unknown())
        .parse(typeof raw === 'string' ? JSON.parse(raw) : raw)
      const metrics: Record<string, number> = {}
      for (const [field, label] of Object.entries(fields)) {
        const value = obj[field]
        if (typeof value === 'number') metrics[label] = value
      }
      extra[key] = JSON.stringify(metrics)
    } catch {
      extra[key] = 'null'
    }
  }
  extra.traffic = JSON.stringify(series.Data ?? [])
  const jobs: Promise<unknown>[] = [
    rankingsTask,
    optional('security', 'DescribeWebProtectionData', {
      ...params,
      Interval,
      MetricNames: [
        'ccAcl_interceptNum',
        'ccManage_interceptNum',
        'ccRate_interceptNum',
      ],
    }),
  ]
  // 边缘函数只能按域名过滤，Pages 云函数和构建数据则是整个站点的汇总。
  if (!slug) {
    // 单次最多 7 天，分段取数后按时间戳去除边界重复点。
    const edgeFunctions = async () => {
      const requests = new Map<number, number>()
      const week = 7 * 86400000
      for (
        let start = time.start.getTime();
        start < time.end.getTime();
        start += week
      ) {
        const end = Math.min(start + week, time.end.getTime())
        const rows = timing.parse(
          await client.request('DescribeTimingFunctionAnalysisData', {
            ...params,
            Interval,
            MetricNames: ['function_requestCount'],
            StartTime: new Date(start).toISOString().slice(0, 19) + 'Z',
            EndTime: new Date(end).toISOString().slice(0, 19) + 'Z',
          }),
        )
        for (const row of rows.Data ?? [])
          for (const metric of row.TypeValue ?? [])
            for (const p of metric.Detail) requests.set(p.Timestamp, p.Value)
      }
      extra.functions = JSON.stringify(
        requests.size
          ? { 请求数: [...requests.values()].reduce((n, v) => n + v, 0) }
          : null,
      )
    }
    jobs.push(
      edgeFunctions().catch(() => {
        extra.functions = 'null'
      }),
    )
    const pages = (
      key: string,
      name: string,
      payload: Record<string, string>,
      fields: Record<string, string>,
    ) =>
      optional(
        key,
        'DescribePagesResources',
        {
          ZoneId: zone,
          Interface: 'pages:' + name,
          Payload: JSON.stringify(payload),
        },
        fields,
      )
    jobs.push(
      pages(
        'cloud',
        'DescribePagesFunctionsRequestDataByZone',
        {
          ZoneId: zone,
          StartTime: params.StartTime,
          EndTime: params.EndTime,
          Interval,
        },
        { CloudFunctions: '云函数请求数' },
      ),
      pages(
        'builds',
        'DescribePagesDeploymentUsage',
        {},
        { dplDailyCount: '今日构建', dplMonthCount: '本月构建' },
      ),
      pages(
        'monthly',
        'DescribeHistoryCloudFunctionStats',
        { ZoneId: zone },
        { TotalInvocation: '本月总调用次数' },
      ),
    )
  }
  await Promise.all(jobs)
  rankLinks(top)
  return { ...report(time, points, top), extra }
}
