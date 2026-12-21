import { Blank } from '#/features/empty'

import {
  CircleAlert,
  ChartNoAxesCombined,
  ArrowRight,
  LoaderCircle,
  X,
} from 'lucide-react'
import { createFileRoute, useRouterState } from '@tanstack/react-router'
import {
  Button,
  Card,
  Skeleton,
  Tabs,
  ProgressBar,
  Tooltip,
} from '@heroui/react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { useState } from 'react'
import { getAnalytics } from '#/features/analytics/analytics.functions'
import { slugInput } from '#/features/links/link-input'

export const Route = createFileRoute('/dashboard/analytics')({
  validateSearch: (s) => ({
    slug: slugInput.safeParse(String(s.slug ?? '')).data,
  }),
  component: Analytics,
})
const titles: Record<string, string> = {
  links: '链接',
  country: '国家 / 地区',
  referrer: '来源',
  device: '设备',
  browser: '浏览器',
  os: '操作系统',
  status: 'HTTP 状态码',
  resource: '资源类型',
  province: '省份',
  method: '请求方法',
  cache: '缓存状态',
}
function Analytics() {
  const { slug } = Route.useSearch()
  const target = useRouterState({
    select: (s) => (s.isLoading ? s.location.pathname : null),
  })
  const navigate = Route.useNavigate()
  const [range, setRange] = useState<'24h' | '7d' | '30d'>('24h')
  const query = useQuery({
    queryKey: ['analytics', slug, range],
    queryFn: () => getAnalytics({ data: { range, slug } }),
  })
  const data = query.data
  const ok = data && !('error' in data) ? data : null
  const peak = Math.max(1, ...(ok?.series.map((p) => p.count) ?? []))
  const metrics = ok?.extra
  const available = metrics ? metricGroups(metrics) : []
  return (
    <>
      <div className="page-title analytics-title">
        <div>
          <small>ANALYTICS</small>
          <h1>访问统计</h1>
        </div>
        <Tabs
          selectedKey={range}
          onSelectionChange={(key) => setRange(key as typeof range)}
        >
          <Tabs.ListContainer>
            <Tabs.List aria-label="时间范围">
              {(['24h', '7d', '30d'] as const).map((key) => (
                <Tabs.Tab
                  key={key}
                  id={key}
                  aria-label={
                    {
                      '24h': '最近 24 小时',
                      '7d': '最近 7 天',
                      '30d': '最近 30 天',
                    }[key]
                  }
                >
                  {key}
                  <Tabs.Indicator />
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
        </Tabs>
      </div>
      {slug && (
        <div className="applied">
          <span
            className="min-w-0 truncate px-3 py-2 text-sm font-medium"
            title={'/' + slug}
          >
            链接 “/{slug}”
          </span>
          <Button
            size="sm"
            isIconOnly
            isPending={target === '/dashboard/analytics'}
            aria-label="清除筛选"
            variant="ghost"
            onPress={() => void navigate({ search: { slug: undefined } })}
          >
            {target === '/dashboard/analytics' ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <X />
            )}
          </Button>
        </div>
      )}
      {query.isPending ? (
        <div className="grid gap-4" aria-label="加载统计">
          <Skeleton className="h-64 rounded-xl" />
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-44 rounded-xl" />
            ))}
          </div>
        </div>
      ) : !ok ? (
        data?.error === 'not_configured' ? (
          <Blank
            icon={ChartNoAxesCombined}
            title="尚未连接统计服务"
            action={
              <Button
                isPending={target === '/dashboard/settings'}
                onPress={() => void navigate({ to: '/dashboard/settings' })}
              >
                {target === '/dashboard/settings' ? '加载中…' : '配置统计服务'}
                <ArrowRight />
              </Button>
            }
          >
            填写当前平台的统计凭据后，即可查看访问趋势和来源分布。
          </Blank>
        ) : (
          <Blank
            icon={CircleAlert}
            title="统计暂时无法加载"
            action={
              <Button
                variant="outline"
                isPending={query.isFetching}
                onPress={() => void query.refetch({ cancelRefetch: false })}
              >
                {query.isFetching ? '加载中…' : '重新加载'}
              </Button>
            }
          >
            请检查统计服务的连接和读取权限。
          </Blank>
        )
      ) : ok.total === 0 &&
        !available.some((group) => group.items.some((item) => item.nonzero)) &&
        !Object.values(ok.top).some((rows) => rows.length) ? (
        <Blank
          icon={ChartNoAxesCombined}
          title="这段时间还没有访问"
          action={
            range !== '30d' ? (
              <Button variant="outline" onPress={() => setRange('30d')}>
                查看最近 30 天
              </Button>
            ) : (
              <Button
                variant="outline"
                isPending={query.isFetching}
                onPress={() => void query.refetch({ cancelRefetch: false })}
              >
                {query.isFetching ? '刷新中…' : '刷新统计'}
              </Button>
            )
          }
        >
          {slug
            ? '/' + slug + ' 在所选时段内没有访问记录。'
            : '分享短链后，访问趋势和来源分布会显示在这里。'}
        </Blank>
      ) : (
        <div className="report">
          <Card>
            <Card.Header>
              <Card.Title>访问总数</Card.Title>
              <Card.Description>
                UTC · {range === '24h' ? '每小时' : '每天'}
              </Card.Description>
            </Card.Header>
            <strong className="text-4xl font-semibold tracking-tight">
              {ok.total.toLocaleString()}
            </strong>
            <div className="chart" role="group" aria-label="访问趋势">
              {ok.series.map((p) => {
                const label =
                  p.key.replace('T', ' ') +
                  (range === '24h' ? ':00' : '') +
                  ' · ' +
                  p.count +
                  ' 次'
                return (
                  <Tooltip key={p.key} delay={50}>
                    <Button aria-label={label} variant="ghost" className="bar">
                      <motion.span
                        initial={{ scaleY: 0 }}
                        animate={{ scaleY: 1 }}
                        style={{
                          height: Math.max(1, (p.count / peak) * 100) + '%',
                        }}
                      />
                    </Button>
                    <Tooltip.Content>{label}</Tooltip.Content>
                  </Tooltip>
                )
              })}
            </div>
            <Card.Footer className="justify-between font-mono text-xs text-muted">
              <span>{ok.series[0]?.key.replace('T', ' ')}</span>
              <span>{ok.series.at(-1)?.key.replace('T', ' ')}</span>
            </Card.Footer>
          </Card>
          <div className="ranks">
            {Object.keys(titles).map((key) => {
              const items = ok.top[key]
              if (!items?.length) return null
              return (
                <Card key={key}>
                  <Card.Title>{titles[key]}</Card.Title>
                  <Card.Content className="rank-list">
                    {items.map((p, i) => {
                      const label =
                        key === 'country' && /^[A-Z]{2}$/.test(p.key)
                          ? (new Intl.DisplayNames('zh-CN', {
                              type: 'region',
                            }).of(p.key) ?? p.key)
                          : p.key || (key === 'referrer' ? '直接访问' : '未知')
                      return (
                        <div key={i} className="rank">
                          <div className="flex justify-between gap-3">
                            <span className="truncate" title={label}>
                              {key === 'links' ? '/' : ''}
                              {label}
                            </span>
                            <strong>{p.count.toLocaleString()}</strong>
                          </div>
                          <ProgressBar
                            aria-label={label}
                            value={p.count}
                            maxValue={Math.max(ok.total, p.count, 1)}
                          >
                            <ProgressBar.Track>
                              <ProgressBar.Fill />
                            </ProgressBar.Track>
                          </ProgressBar>
                        </div>
                      )
                    })}
                  </Card.Content>
                </Card>
              )
            })}
          </div>
          {available.length > 0 && (
            <section className="metric-groups" aria-label="平台指标">
              {available.map(({ title, items }) => (
                <Card key={title}>
                  <Card.Title>{title}</Card.Title>
                  <Card.Content className="metric-list">
                    {items.map(({ label, value }) => (
                      <div key={label} className="metric-row">
                        <span>{label}</span>
                        <strong>{value}</strong>
                      </div>
                    ))}
                  </Card.Content>
                </Card>
              ))}
            </section>
          )}
        </div>
      )}
    </>
  )
}

const panels: Record<string, string> = {
  traffic: '流量与带宽',
  performance: '请求性能',
  security: '安全拦截',
  functions: '边缘函数 · 当前域名',
  cloud: 'Pages 请求 · 站点',
  builds: 'Pages 构建 · 站点',
  monthly: '本月用量 · 站点',
}
const labels: Record<string, string> = {
  l7Flow_request: '请求数',
  l7Flow_outFlux: '下行流量',
  l7Flow_inFlux: '上行流量',
  l7Flow_flux: '总流量',
  l7Flow_outBandwidth: '下行峰值带宽',
  l7Flow_inBandwidth: '上行峰值带宽',
  l7Flow_bandwidth: '峰值总带宽',
  l7Flow_requestRate: '峰值请求速率',
  l7Flow_avgResponseTime: '最高平均响应时间',
  l7Flow_avgFirstByteResponseTime: '最高平均首字节时间',
  ccAcl_interceptNum: '自定义规则拦截',
  ccManage_interceptNum: 'CC 防护拦截',
  ccRate_interceptNum: '频率限制拦截',
}
function formatMetric(name: string, value: number) {
  const units = /flux$/i.test(name)
    ? ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
    : /bandwidth$/i.test(name)
      ? ['bps', 'Kbps', 'Mbps', 'Gbps', 'Tbps']
      : name.endsWith('Time')
        ? ['ms']
        : name.endsWith('Rate')
          ? ['次/秒']
          : ['']
  let i = 0
  while (value >= 1000 && i < units.length - 1) {
    value /= 1000
    i++
  }
  return [value.toLocaleString('zh-CN', { maximumFractionDigits: 2 }), units[i]]
    .filter(Boolean)
    .join(' ')
}
function metricGroups(metrics: Record<string, Record<string, number>>) {
  return Object.entries(panels).flatMap(([key, title]) => {
    const items = Object.entries(metrics[key] ?? {}).flatMap(
      ([name, value]) => {
        const label = labels[name] ?? (/[一-龥]/.test(name) ? name : null)
        return label && Number.isFinite(value)
          ? [{ label, value: formatMetric(name, value), nonzero: value !== 0 }]
          : []
      },
    )
    return items.length ? [{ title, items }] : []
  })
}
