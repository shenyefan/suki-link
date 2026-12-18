import { Blank } from '#/features/empty'

import { CircleAlert, ChartNoAxesCombined, ArrowRight } from 'lucide-react'
import { createFileRoute } from '@tanstack/react-router'
import {
  Button,
  Card,
  Skeleton,
  Tabs,
  Chip,
  ProgressBar,
  Tooltip,
  Disclosure,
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
}
function Analytics() {
  const { slug } = Route.useSearch()
  const navigate = Route.useNavigate()
  const [range, setRange] = useState<'24h' | '7d' | '30d'>('24h')
  const query = useQuery({
    queryKey: ['analytics', slug, range],
    queryFn: () => getAnalytics({ data: { range, slug } }),
  })
  const data = query.data
  const ok = data && !('error' in data) ? data : null
  const peak = Math.max(1, ...(ok?.series.map((p) => p.count) ?? []))
  return (
    <>
      <div className="page-title analytics-title">
        <div>
          <small>ANALYTICS</small>
          <div className="actions">
            <h1>访问统计</h1>
            {ok && (
              <Chip size="sm" variant="soft">
                {
                  {
                    teo: 'EdgeOne',
                    database: '数据库',
                    cloudflare: 'Cloudflare',
                  }[ok.source]
                }
              </Chip>
            )}
          </div>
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
        <div className="actions mb-5">
          <Chip className="max-w-full truncate" variant="soft">
            /{slug}
          </Chip>
          <Button
            size="sm"
            variant="ghost"
            onPress={() => void navigate({ search: { slug: undefined } })}
          >
            查看全部统计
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
                onPress={() => void navigate({ to: '/dashboard/settings' })}
              >
                配置统计服务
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
              <Button variant="outline" onPress={() => void query.refetch()}>
                重新加载
              </Button>
            }
          >
            请检查统计服务的连接和读取权限。
          </Blank>
        )
      ) : ok.total === 0 ? (
        <Blank
          icon={ChartNoAxesCombined}
          title="这段时间还没有访问"
          action={
            range !== '30d' ? (
              <Button variant="outline" onPress={() => setRange('30d')}>
                查看最近 30 天
              </Button>
            ) : (
              <Button variant="outline" onPress={() => void query.refetch()}>
                刷新统计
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
            {Object.entries(ok.top).map(([key, items]) => (
              <Card key={key}>
                <Card.Title>{titles[key]}</Card.Title>
                {!items.length && <Card.Description>暂无数据</Card.Description>}
                {items.map((p, i) => {
                  const label =
                    key === 'country' && /^[A-Z]{2}$/.test(p.key)
                      ? (new Intl.DisplayNames('zh-CN', { type: 'region' }).of(
                          p.key,
                        ) ?? p.key)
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
              </Card>
            ))}
          </div>
          {'extra' in ok && !!ok.extra && (
            <EdgeMetrics metrics={ok.extra as Record<string, string>} />
          )}
        </div>
      )}
    </>
  )
}
const panels: Record<string, string> = {
  traffic: '流量与带宽',
  security: '安全拦截',
  functions: '云函数',
  builds: 'Pages 构建',
  monthly: '云函数月度统计',
}
function EdgeMetrics({ metrics }: { metrics: Record<string, string> }) {
  return (
    <Card>
      <Card.Title>EdgeOne 平台指标</Card.Title>
      {Object.entries(metrics).map(([key, value]) => {
        const rows = new Map<string, number>()
        function visit(node: unknown, path: string) {
          if (Array.isArray(node)) {
            node.forEach((v) => visit(v, path))
            return
          }
          if (!node || typeof node !== 'object') return
          const record = node as Record<string, unknown>
          const label =
            typeof record.MetricName === 'string' ? record.MetricName : path
          for (const [field, v] of Object.entries(record)) {
            if (['Timestamp', 'StartTime', 'EndTime'].includes(field)) continue
            if (typeof v === 'number') {
              const title = field === 'Value' ? label : field
              rows.set(
                title,
                title.includes('Bandwidth')
                  ? Math.max(rows.get(title) ?? 0, v)
                  : (rows.get(title) ?? 0) + v,
              )
            } else if (typeof v === 'object') visit(v, label)
          }
        }
        try {
          const parsed: unknown = JSON.parse(value)
          visit(
            typeof parsed === 'string' ? JSON.parse(parsed) : parsed,
            panels[key] ?? key,
          )
        } catch {
          rows.clear()
        }
        return (
          <Disclosure key={key}>
            <Disclosure.Heading>
              <Disclosure.Trigger>
                {panels[key] ?? key}
                <Disclosure.Indicator />
              </Disclosure.Trigger>
            </Disclosure.Heading>
            <Disclosure.Content>
              <Disclosure.Body>
                {rows.size
                  ? [...rows].map(([name, num]) => (
                      <div className="flex justify-between gap-3" key={name}>
                        <span className="break-all">
                          {name.includes('Bandwidth') ? '峰值带宽' : name}
                        </span>
                        <strong>{num.toLocaleString()}</strong>
                      </div>
                    ))
                  : '暂无可用数据'}
              </Disclosure.Body>
            </Disclosure.Content>
          </Disclosure>
        )
      })}
    </Card>
  )
}
