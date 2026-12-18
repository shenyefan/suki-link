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
  functionName: string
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
  if (!zone) {
    const zones = z
      .object({
        Zones: z.array(z.object({ ZoneId: z.string(), ZoneName: z.string() })),
      })
      .parse(await client.request('DescribeZones', {}))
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
  const fields = {
    country: 'country',
    referrer: 'referers',
    device: 'ua_device',
    browser: 'ua_browser',
    os: 'ua_os',
    ...(!slug ? { links: 'url' } : {}),
  }
  for (const [key, field] of Object.entries(fields)) {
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
  }
  rankLinks(top)
  const extra: Record<string, string> = {}
  const optional = async (
    key: string,
    action: string,
    input: Record<string, unknown>,
  ) => {
    try {
      const value = z
        .object({
          Data: z.unknown().optional(),
          Result: z.unknown().optional(),
        })
        .parse(await client.request(action, input))
      extra[key] = JSON.stringify(value.Data ?? value.Result ?? null)
    } catch {
      extra[key] = 'null'
    }
  }
  extra.traffic = JSON.stringify(series.Data ?? [])
  await optional('security', 'DescribeWebProtectionData', {
    ...params,
    Interval,
    MetricNames: [
      'ccAcl_interceptNum',
      'ccManage_interceptNum',
      'ccRate_interceptNum',
    ],
  })
  await optional('functions', 'DescribeTimingFunctionAnalysisData', {
    ...params,
    Interval,
    MetricNames: ['function_requestCount', 'function_cpuCostTime'],
    Filters: [
      ...params.Filters,
      ...(c.functionName ? [filter('functionName', c.functionName)] : []),
    ],
  })
  await optional('builds', 'DescribePagesResources', {
    ZoneId: zone,
    Interface: 'pages:DescribePagesDeploymentUsage',
    Payload: '{}',
  })
  await optional('monthly', 'DescribePagesResources', {
    ZoneId: zone,
    Interface: 'pages:DescribeHistoryCloudFunctionStats',
    Payload: JSON.stringify({ ZoneId: zone }),
  })
  return { ...report(time, points, top), extra }
}
