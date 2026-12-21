import { SecretField } from '#/features/secret-field'
import { Backup } from '#/features/links/backup'
import { Blank } from '#/features/empty'
import {
  CircleAlert,
  Database,
  RefreshCw,
  HardDriveDownload,
} from 'lucide-react'
import { writeError } from '#/features/write-error'
import { createFileRoute } from '@tanstack/react-router'
import {
  Button,
  Card,
  Form,
  Input,
  Label,
  TextField,
  Skeleton,
  toast,
  Select,
  ListBox,
  Link,
  Description,
} from '@heroui/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  readSettings,
  checkEdge,
  saveSettings,
} from '#/features/settings/settings.functions'
import { settingsBatch } from '#/features/settings/input'
import { rebuildKV } from '#/features/links/backup.functions'

export const Route = createFileRoute('/dashboard/settings')({
  component: Settings,
})
function Settings() {
  const query = useQuery({
    queryKey: ['settings'],
    queryFn: () => readSettings(),
  })
  const [busy, setBusy] = useState('')
  const [revision, setRevision] = useState(0)
  const data = query.data
  const client = useQueryClient()
  const probe = useQuery({
    queryKey: ['edge-status'],
    queryFn: () => checkEdge(),
    enabled: !!data?.kv,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const status = probe.data
  if (!data)
    return query.isPending ? (
      <>
        <div className="page-title">
          <div>
            <small>SETTINGS</small>
            <h1>设置</h1>
          </div>
        </div>
        <div className="settings-layout" aria-label="加载设置">
          <nav>
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-8 w-20 rounded-md" />
            ))}
          </nav>
          <div className="settings">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-56 rounded-xl" />
            ))}
          </div>
        </div>
      </>
    ) : (
      <Blank
        icon={CircleAlert}
        title="设置读取失败"
        action={
          <Button
            isPending={query.isFetching}
            onPress={() => void query.refetch({ cancelRefetch: false })}
          >
            {query.isFetching ? '加载中…' : '重试'}
          </Button>
        }
      >
        请检查网络后重新加载。
      </Blank>
    )
  async function rebuild() {
    setBusy('kv')
    let total = 0
    toast('正在同步边缘数据…')
    try {
      let stage: 'write' | 'clean' = 'write',
        cursor: string | undefined
      for (;;) {
        const result: Awaited<ReturnType<typeof rebuildKV>> = await rebuildKV({
          data: { stage, cursor },
        })
        if (!result.stage) throw new Error()
        if (stage === 'write') total += result.processed

        if (result.stage === 'done') break
        stage = result.stage === 'write' ? 'write' : 'clean'
        cursor = result.cursor
      }
      toast.success('重建完成，共写入 ' + total + ' 条链接')
    } catch {
      toast.danger('同步失败，请重试')
    } finally {
      setBusy('')
      void probe.refetch()
    }
  }
  function group(key: string, title: string, fields: React.ReactNode) {
    return (
      <Card id={key}>
        <Card.Title>{title}</Card.Title>
        <Description>
          {key === 'redirect'
            ? '主页地址留空时展示默认首页。'
            : key === 'link'
              ? '保留词会阻止创建同名短链。'
              : '密码框中的星号表示已保存。删除内容并保存即可清除。'}
        </Description>
        <div className="grid gap-4">{fields}</div>
      </Card>
    )
  }
  function field(
    name: string,
    label: string,
    value?: string | number,
    secret = false,
  ) {
    if (secret)
      return (
        <SecretField name={name} label={label} mask={String(value ?? '')} />
      )
    const numeric = typeof value === 'number'
    return (
      <TextField
        name={name}
        defaultValue={String(value ?? '')}
        isRequired={numeric}
      >
        <Label>{label}</Label>
        <Input
          autoComplete="off"
          type="text"
          inputMode={numeric ? 'numeric' : 'text'}
        />
      </TextField>
    )
  }
  return (
    <>
      <div className="page-title">
        <div>
          <small>SETTINGS</small>
          <h1>设置</h1>
        </div>
        <Button
          type="submit"
          form="settings-form"
          isDisabled={!!busy}
          isPending={busy === 'save'}
        >
          {busy === 'save' ? '保存中…' : '保存'}
        </Button>
      </div>
      <div className="settings-layout">
        <nav aria-label="设置分区">
          <Link href="#redirect">跳转设置</Link>
          <Link href="#link">链接规则</Link>
          {data.analytics !== 'database' && (
            <Link href={'#' + data.analytics}>统计凭据</Link>
          )}
          {data.kv && <Link href="#edge-data">边缘数据</Link>}
          <Link href="#backup">导入导出</Link>
        </nav>
        <div className="settings">
          <Form
            className="settings"
            id="settings-form"
            key={revision}
            onSubmit={async (e) => {
              e.preventDefault()
              if (busy) return
              const form = new FormData(e.currentTarget)
              const value = (name: string) =>
                String(form.get(name) ?? '').trim()
              const credential = (
                key: 'secretId' | 'secretKey' | 'apiToken',
              ) => (data[key] && value(key) === data[key] ? '***' : value(key))
              if (
                !['slugLength', 'passwordTtl'].every((key) =>
                  /^\d+$/.test(value(key)),
                )
              ) {
                toast.danger('随机长度和密码有效期请填写整数')
                return
              }
              const input = settingsBatch.safeParse([
                {
                  key: 'redirect',
                  value: {
                    status: Number(value('status')),
                    homeUrl: value('homeUrl') || null,
                  },
                },
                {
                  key: 'link',
                  value: {
                    slugLength: Number(value('slugLength')),
                    passwordTtl: Number(value('passwordTtl')),
                    reservedSlugs: value('reservedSlugs')
                      .split(/[，,\s]+/)
                      .filter(Boolean),
                  },
                },
                ...(data.analytics === 'database'
                  ? []
                  : [
                      {
                        key: data.analytics,
                        value: {
                          secretId: credential('secretId'),
                          secretKey: credential('secretKey'),
                          apiToken: credential('apiToken'),
                          region: value('region') || 'ap-guangzhou',
                          zoneId:
                            value('zoneId') ||
                            (data.analytics === 'teo' ? null : ''),
                        },
                      },
                    ]),
              ])
              if (!input.success) {
                toast.danger('请检查输入格式和范围')
                return
              }
              setBusy('save')
              try {
                const result = await saveSettings({ data: input.data })
                if (result.error) toast.danger(writeError(result.error))
                else toast.success('已保存')
                if (!result.error) {
                  await query.refetch()
                  setRevision((n) => n + 1)
                  void client.invalidateQueries({ queryKey: ['analytics'] })
                }
              } catch {
                toast.danger('保存失败')
              } finally {
                setBusy('')
              }
            }}
          >
            {group(
              'redirect',
              '跳转',
              <>
                <Select
                  name="status"
                  defaultValue={String(data.redirect.status)}
                  isRequired
                >
                  <Label>跳转状态码</Label>
                  <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                  </Select.Trigger>
                  <Select.Popover>
                    <ListBox>
                      {[
                        '301 永久跳转',
                        '302 临时跳转',
                        '307 临时跳转，保留请求方法',
                        '308 永久跳转，保留请求方法',
                      ].map((label) => (
                        <ListBox.Item
                          key={label}
                          id={label.slice(0, 3)}
                          textValue={label}
                        >
                          {label}
                          <ListBox.ItemIndicator />
                        </ListBox.Item>
                      ))}
                    </ListBox>
                  </Select.Popover>
                </Select>
                {field('homeUrl', '主页地址', data.redirect.homeUrl ?? '')}
              </>,
            )}
            {group(
              'link',
              '链接',
              <>
                {field('slugLength', '随机长度（4–32）', data.link.slugLength)}
                {field(
                  'reservedSlugs',
                  '保留词（逗号分隔）',
                  data.link.reservedSlugs.join(', '),
                )}
                {field(
                  'passwordTtl',
                  '密码有效期（秒）',
                  data.link.passwordTtl,
                )}
              </>,
            )}
            {data.analytics === 'cloudflare' &&
              group(
                'cloudflare',
                'Cloudflare 统计',
                <>
                  {field('zoneId', 'Zone ID', data.zoneId)}
                  {field('apiToken', 'API Token', data.apiToken, true)}
                </>,
              )}
            {data.analytics === 'teo' &&
              group(
                'teo',
                'EdgeOne 统计',
                <>
                  {field('secretId', 'Secret ID', data.secretId, true)}
                  {field('secretKey', 'Secret Key', data.secretKey, true)}
                  {field('region', '地域', data.region || 'ap-guangzhou')}
                  {field(
                    'zoneId',
                    'Pages Zone ID（默认自动查找 default-pages-zone）',
                    data.zoneId,
                  )}
                </>,
              )}
          </Form>{' '}
          {data.kv && (
            <Card id="edge-data">
              <div className="section-title">
                <Card.Title>
                  <Database />
                  边缘数据
                </Card.Title>
              </div>
              <Card.Description>
                重建会同步站点配置和全部短链，并清理失效的边缘记录。
              </Card.Description>
              <div className="edge-info">
                {probe.isFetching ? (
                  [1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-14 rounded-lg" />
                  ))
                ) : (
                  <>
                    <div>
                      <small>存储服务</small>
                      <strong>{status?.provider ?? '—'}</strong>
                    </div>
                    <div>
                      <small>KV 读取</small>
                      <strong>
                        {!status || probe.isError
                          ? '未确认'
                          : status.readable
                            ? '正常'
                            : '失败'}
                      </strong>
                    </div>
                    <div>
                      <small>上次检测</small>
                      <strong>
                        {status
                          ? new Date(status.checkedAt).toLocaleTimeString(
                              'zh-CN',
                            )
                          : '—'}
                      </strong>
                    </div>
                  </>
                )}{' '}
              </div>

              <Card.Footer className="justify-end">
                <div className="actions">
                  <Button
                    variant="ghost"
                    isDisabled={!!busy}
                    isPending={probe.isFetching}
                    onPress={() => void probe.refetch()}
                  >
                    <RefreshCw />
                    {probe.isFetching ? '检测中…' : '重新检测'}
                  </Button>
                  <Button
                    variant="outline"
                    isPending={busy === 'kv'}
                    isDisabled={!!busy}
                    onPress={() => void rebuild()}
                  >
                    {busy === 'kv' ? '重建中…' : '重建边缘数据'}
                  </Button>
                </div>
              </Card.Footer>
            </Card>
          )}
          <Card id="backup">
            <Card.Title>
              <HardDriveDownload />
              导入导出
            </Card.Title>
            <Card.Description>
              使用 JSON
              文件备份或恢复链接。导入时会跳过已有短码。备份包含密码摘要，请妥善保管。
            </Card.Description>
            <Backup
              refresh={(message) => {
                if (message) toast(message)
                void client.invalidateQueries({ queryKey: ['links'] })
              }}
            />
          </Card>
        </div>
      </div>
    </>
  )
}
