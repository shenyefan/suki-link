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
// EdgeOne province 使用腾讯云区域 ID，见 https://cloud.tencent.com/document/product/228/6316
const provinces = new Map<number, string>([
  [22, '北京'],
  [86, '内蒙古'],
  [146, '山西'],
  [1069, '河北'],
  [1177, '天津'],
  [119, '宁夏'],
  [152, '陕西'],
  [1208, '甘肃'],
  [1467, '青海'],
  [1468, '新疆'],
  [145, '黑龙江'],
  [1445, '吉林'],
  [1464, '辽宁'],
  [2, '福建'],
  [120, '江苏'],
  [121, '安徽'],
  [122, '山东'],
  [1050, '上海'],
  [1442, '浙江'],
  [182, '河南'],
  [1135, '湖北'],
  [1465, '江西'],
  [1466, '湖南'],
  [118, '贵州'],
  [153, '云南'],
  [1051, '重庆'],
  [1068, '四川'],
  [1155, '西藏'],
  [4, '广东'],
  [173, '广西'],
  [1441, '海南'],
  [0, '其他'],
  [1, '港澳台'],
  [-1, '境外'],
])
function provinceName(code: string) {
  return /^-?\d+$/.test(code)
    ? (provinces.get(Number(code)) ?? '未知地区（' + code + '）')
    : code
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
  const extended = {
    ...fields,
    status: 'edgeResponseStatus',
    method: 'clientRequestHTTPMethod',
    cache: 'cacheStatus',
  }
  async function load(selected: Record<string, string>) {
    const groups = Object.entries(selected)
      .map(
        ([key, field]) =>
          key +
          ': httpRequestsAdaptiveGroups(limit: ' +
          (key === 'series' ? 30 : 100) +
          ', filter: $filter, orderBy: [count_DESC]) { count dimensions { key: ' +
          field +
          ' } }',
      )
      .join('\n')
    const response = await fetch(
      'https://api.cloudflare.com/client/v4/graphql',
      {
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
      },
    )
    if (!response.ok) throw new Error('Cloudflare analytics')
    const row = z.object({
      count: z.number(),
      dimensions: z.object({
        key: z.union([z.string(), z.number().transform(String)]).nullable(),
      }),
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
    for (const key of Object.keys(selected)) {
      const values = zone?.[key]
      if (!values) {
        if (key in fields) throw new Error('Missing analytics group')
        continue
      }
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
  try {
    return await load(extended)
  } catch {
    return load(fields)
  }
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
function summarize(data: unknown) {
  const metrics: Record<string, number> = {}
  const rows = timing.safeParse({ Data: data })
  if (!rows.success) return metrics
  for (const row of rows.data.Data ?? [])
    for (const { MetricName: name, Detail } of row.TypeValue ?? []) {
      if (!Detail.length) continue
      const peak =
        /bandwidth|requestRate|avgResponseTime|avgFirstByteResponseTime/i.test(
          name,
        )
      for (const { Value } of Detail)
        metrics[name] = peak
          ? Math.max(metrics[name] ?? 0, Value)
          : (metrics[name] ?? 0) + Value
    }
  return metrics
}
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
    status: 'statusCode',
    resource: 'resourceType',
    province: 'province',
    ...(!slug ? { links: 'url' } : {}),
  }
  const rankingsTask = Promise.allSettled(
    Object.entries(dimensions).map(async ([key, field]) => {
      const rows = rankings.parse(
        await client.request('DescribeTopL7AnalysisData', {
          ...params,
          MetricName: 'l7Flow_request_' + field,
          Limit: 100,
        }),
      )
      top[key] = (rows.Data ?? [])
        .flatMap((row) =>
          row.DetailData.map((p) => ({
            key:
              key === 'links'
                ? linkKey(p.Key)
                : key === 'province'
                  ? provinceName(p.Key)
                  : p.Key,
            count: p.Value,
          })),
        )
        .sort((a, b) => b.count - a.count)
    }),
  )
  const extra: Record<string, Record<string, number>> = {}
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
        extra[key] = summarize(raw)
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
      extra[key] = metrics
    } catch {
      extra[key] = {}
    }
  }
  extra.traffic = summarize(series.Data)
  const jobs: Promise<unknown>[] = [
    rankingsTask,
    optional('performance', 'DescribeTimingL7AnalysisData', {
      ...params,
      Interval,
      MetricNames: [
        'l7Flow_inFlux',
        'l7Flow_flux',
        'l7Flow_inBandwidth',
        'l7Flow_bandwidth',
        'l7Flow_requestRate',
        'l7Flow_avgResponseTime',
        'l7Flow_avgFirstByteResponseTime',
      ],
    }),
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
      if (requests.size)
        extra.functions = {
          请求数: [...requests.values()].reduce((n, v) => n + v, 0),
        }
    }
    jobs.push(
      edgeFunctions().catch(() => {
        extra.functions = {}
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
        {
          CloudFunctions: '云函数请求数',
          Agent: '智能体请求数',
          TotalValue: '总请求数',
        },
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
        {
          TotalInvocation: '本月总调用次数',
          SandboxGbSeconds: '沙箱用量（GB·s）',
          SandboxMonthlyLimit: '沙箱月度限额',
        },
      ),
    )
  }
  await Promise.all(jobs)
  rankLinks(top)
  return { ...report(time, points, top), extra }
}
