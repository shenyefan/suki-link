import { writeError } from '#/features/write-error'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import {
  infiniteQueryOptions,
  useInfiniteQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  Button,
  Card,
  Dropdown,
  Chip,
  Tooltip,
  Skeleton,
  toast,
  Modal,
} from '@heroui/react'
import {
  ArrowRightLeft,
  ArrowUpDown,
  Check,
  Clock,
  Copy,
  LoaderCircle,
  Ellipsis,
  ExternalLink,
  EyeOff,
  Link2,
  Lock,
  Plus,
  QrCode,
  CalendarDays,
  ShieldAlert,
  Trash2,
  Pencil,
  CircleAlert,
  SearchX,
  X,
} from 'lucide-react'
import { motion } from 'motion/react'
import { QRCodeSVG } from 'qrcode.react'
import { listLinks, deleteLink } from './links.functions'
import { Editor } from './editor'
import { Blank } from '../empty'
import { useWorkspaceSearch } from '../search'

type Page = Awaited<ReturnType<typeof listLinks>>
export type Item = Page['items'][number]
const orders = { newest: '最新创建', oldest: '最早创建', slug: '短链名称' }
type Dialog =
  { kind: 'create' } | { kind: 'edit' | 'qr' | 'delete'; item: Item }
export function linkPage(search: string, sort: keyof typeof orders) {
  return infiniteQueryOptions({
    queryKey: ['links', search, sort],
    initialPageParam: null as Page['cursor'],
    queryFn: ({ pageParam }) =>
      listLinks({ data: { search, sort, cursor: pageParam ?? undefined } }),
    getNextPageParam: (page) => page.cursor,
  })
}
export function Links() {
  const targetSlug = useRouterState({
    select: (s) =>
      s.isLoading && s.location.pathname === '/dashboard/analytics'
        ? s.location.search.slug
        : undefined,
  })
  const [copying, setCopying] = useState('')
  const navigate = useNavigate()
  const client = useQueryClient()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const { filter: search, clear, open } = useWorkspaceSearch()
  const [sort, setSort] = useState<keyof typeof orders>('newest')
  const [copied, setCopied] = useState('')
  const [clock, setClock] = useState(0)
  const [busy, setBusy] = useState(false)
  const [base, setBase] = useState('')

  const more = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setBase(location.origin)
    setClock(Date.now())
    const timer = setInterval(() => setClock(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])

  const query = useInfiniteQuery(linkPage(search, sort))
  const {
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = query
  useEffect(() => {
    const el = more.current
    if (!el || !hasNextPage || isFetchingNextPage || isFetchNextPageError)
      return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void fetchNextPage()
      },
      { rootMargin: '200px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError])
  const items = query.data?.pages.flatMap((p) => p.items) ?? []
  function refresh(message = '') {
    setDialog(null)
    if (message) toast(message)
    void client.invalidateQueries({ queryKey: ['links'] })
  }
  async function remove(row: Item) {
    setBusy(true)
    try {
      const result = await deleteLink({ data: row.id })
      refresh('error' in result ? writeError(result.error) : '已删除链接')
    } catch {
      refresh('删除失败，请重试。')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="page-title">
        <div>
          <small>LINKS</small>
          <h1>链接管理</h1>
        </div>
        <div className="actions">
          <Dropdown>
            <Button variant="outline" aria-label={'排序：' + orders[sort]}>
              <ArrowUpDown />
              <span className="sort-label">{orders[sort]}</span>
            </Button>
            <Dropdown.Popover>
              <Dropdown.Menu
                aria-label="排序"
                selectionMode="single"
                selectedKeys={[sort]}
                onAction={(key) => setSort(key as keyof typeof orders)}
              >
                {Object.entries(orders).map(([key, label]) => (
                  <Dropdown.Item key={key} id={key} textValue={label}>
                    {label}
                    <Dropdown.ItemIndicator />
                  </Dropdown.Item>
                ))}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
          <Button onPress={() => setDialog({ kind: 'create' })}>
            <Plus />
            新建链接
          </Button>
        </div>
      </div>
      {search && (
        <div className="applied">
          <Button variant="ghost" onPress={open}>
            <span className="truncate">搜索 “{search}”</span>
          </Button>
          <Button
            size="sm"
            isIconOnly
            aria-label="清除筛选"
            variant="ghost"
            onPress={clear}
          >
            <X />
          </Button>
        </div>
      )}

      {query.isPending ? (
        <div className="link-grid" aria-label="加载中">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-44 rounded-xl" />
          ))}
        </div>
      ) : query.isError && !items.length ? (
        <Blank
          icon={CircleAlert}
          title="无法加载链接"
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
          请检查网络连接，已保存的链接不会受影响。
        </Blank>
      ) : !items.length ? (
        search ? (
          <Blank
            icon={SearchX}
            title="没有匹配的链接"
            action={
              <>
                <Button variant="outline" onPress={clear}>
                  查看全部
                </Button>
                <Button onPress={open}>修改搜索</Button>
              </>
            }
          >
            试试更短的关键词，或用目标域名和备注查找。
          </Blank>
        ) : (
          <Blank
            icon={Link2}
            title="创建第一条短链"
            action={
              <Button onPress={() => setDialog({ kind: 'create' })}>
                <Plus />
                新建链接
              </Button>
            }
          >
            粘贴目标地址，生成可分享的短链和二维码。
          </Blank>
        )
      ) : null}
      <div className="link-grid">
        {items.map((item, index) => {
          const href = base + '/' + item.slug
          const expired = !!item.expiresAt && item.expiresAt.getTime() <= clock
          const stats = () =>
            void navigate({
              to: '/dashboard/analytics',
              search: { slug: item.slug },
            })
          const copy = async () => {
            if (copying) return
            setCopying(item.id)
            try {
              await navigator.clipboard.writeText(href)
              setCopied(item.id)
              setTimeout(() => setCopied((v) => (v === item.id ? '' : v)), 1400)
              toast('已复制短链')
            } catch {
              toast.danger('复制失败，请检查剪贴板权限')
            } finally {
              setCopying('')
            }
          }
          const flags = [
            { show: item.hasPassword, label: '密码保护', icon: Lock },
            { show: item.confirm, label: '跳转前确认', icon: ShieldAlert },
            { show: item.cloaking, label: '遮蔽跳转', icon: EyeOff },
            {
              show: item.forwardQuery,
              label: '透传参数',
              icon: ArrowRightLeft,
            },
          ].filter((f) => f.show)
          return (
            <motion.article
              key={item.id}
              layout="position"
              initial={{ y: 8, opacity: 0.45 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{
                duration: 0.24,
                delay: Math.min(index % 50, 6) * 0.032,
                layout: { duration: 0.18 },
              }}
            >
              <Card className="link-card">
                <Card.Header>
                  <Button
                    variant="ghost"
                    className="card-target"
                    isPending={targetSlug === item.slug}
                    onPress={stats}
                    aria-label={'查看 /' + item.slug + ' 的统计'}
                  >
                    <span className="slug-icon">
                      {targetSlug === item.slug ? (
                        <LoaderCircle className="animate-spin" />
                      ) : (
                        <Link2 />
                      )}
                    </span>
                    <span className="short-url" title={href}>
                      <span>{base.replace(/^https?:\/\//, '')}/</span>
                      <b>{item.slug}</b>
                    </span>
                  </Button>
                  <Tooltip delay={300}>
                    <Button
                      variant="ghost"
                      isIconOnly
                      size="sm"
                      isPending={copying === item.id}
                      isDisabled={!!copying && copying !== item.id}
                      aria-label={copying === item.id ? '复制中' : '复制短链'}
                      onPress={copy}
                    >
                      {copying === item.id ? (
                        <LoaderCircle className="animate-spin" />
                      ) : copied === item.id ? (
                        <Check />
                      ) : (
                        <Copy />
                      )}
                    </Button>
                    <Tooltip.Content>复制短链</Tooltip.Content>
                  </Tooltip>
                  <Dropdown>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      aria-label="更多操作"
                    >
                      <Ellipsis />
                    </Button>
                    <Dropdown.Popover placement="bottom end">
                      <Dropdown.Menu
                        aria-label="链接操作"
                        onAction={(key) => {
                          if (key === 'open')
                            window.open(
                              item.url,
                              '_blank',
                              'noopener,noreferrer',
                            )
                          if (key === 'delete')
                            setDialog({ kind: 'delete', item })
                        }}
                      >
                        <Dropdown.Item id="open" textValue="打开目标地址">
                          <ExternalLink />
                          打开目标地址
                        </Dropdown.Item>
                        <Dropdown.Item
                          id="delete"
                          textValue="删除"
                          variant="danger"
                        >
                          <Trash2 />
                          删除链接
                        </Dropdown.Item>
                      </Dropdown.Menu>
                    </Dropdown.Popover>
                  </Dropdown>
                </Card.Header>
                <Card.Content>
                  <p
                    className="truncate"
                    title={item.comment || new URL(item.url).hostname}
                  >
                    {item.comment || new URL(item.url).hostname}
                  </p>
                  <p className="destination truncate" title={item.url}>
                    {item.url}
                  </p>
                </Card.Content>
                <Card.Footer>
                  {item.expiresAt ? (
                    <Chip
                      size="sm"
                      color={expired ? 'danger' : 'warning'}
                      variant="soft"
                    >
                      <Clock />
                      {expired
                        ? '已过期'
                        : item.expiresAt.toLocaleDateString('sv-SE') + ' 到期'}
                    </Chip>
                  ) : (
                    <span className="created">
                      <CalendarDays />
                      {item.createdAt.toISOString().slice(0, 10)}
                    </span>
                  )}
                  {flags.map(({ label, icon: Icon }) => (
                    <Tooltip key={label} delay={100}>
                      <Button
                        variant="ghost"
                        size="sm"
                        isIconOnly
                        aria-label={label}
                        onPress={() => setDialog({ kind: 'edit', item })}
                      >
                        <Icon />
                      </Button>
                      <Tooltip.Content>{label}</Tooltip.Content>
                    </Tooltip>
                  ))}
                  <div className="grow" />
                  <Tooltip delay={200}>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      aria-label="二维码"
                      onPress={() => setDialog({ kind: 'qr', item })}
                    >
                      <QrCode />
                    </Button>
                    <Tooltip.Content>二维码</Tooltip.Content>
                  </Tooltip>
                  <Tooltip delay={200}>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      aria-label="编辑链接"
                      onPress={() => setDialog({ kind: 'edit', item })}
                    >
                      <Pencil />
                    </Button>
                    <Tooltip.Content>编辑链接</Tooltip.Content>
                  </Tooltip>
                </Card.Footer>
              </Card>
            </motion.article>
          )
        })}
      </div>
      <div ref={more}>
        {isFetchingNextPage ? (
          <div className="link-grid mt-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-44 rounded-xl" />
            ))}
          </div>
        ) : (
          hasNextPage && (
            <Button
              variant="ghost"

              onPress={() => void fetchNextPage()}
            >
              {isFetchNextPageError ? '重试' : '加载更多'}
            </Button>
          )
        )}
      </div>
      {dialog && (
        <Modal.Backdrop
          isOpen
          onOpenChange={(visible) => {
            if (!visible && !busy) setDialog(null)
          }}
        >
          <Modal.Container placement="center" className="p-3">
            <Modal.Dialog className="link-dialog">
              {!busy && <Modal.CloseTrigger aria-label="关闭" />}
              <Modal.Header>
                <Modal.Heading>
                  {dialog.kind === 'delete' ? (
                    <Trash2 />
                  ) : dialog.kind === 'qr' ? (
                    <QrCode />
                  ) : (
                    <Link2 />
                  )}
                  {
                    {
                      create: '新建链接',
                      edit: '编辑链接',
                      delete: '删除链接',
                      qr: '短链二维码',
                    }[dialog.kind]
                  }
                </Modal.Heading>
              </Modal.Header>
              {dialog.kind === 'qr' ? (
                <Modal.Body>
                  <div className="mx-auto bg-white p-4">
                    <QRCodeSVG
                      size={200}
                      value={base + '/' + dialog.item.slug}
                    />
                  </div>
                  <p className="text-center break-all">
                    {base}/{dialog.item.slug}
                  </p>
                </Modal.Body>
              ) : dialog.kind === 'delete' ? (
                <>
                  <Modal.Body>
                    删除 /{dialog.item.slug} 后无法恢复，访问记录也会删除。
                  </Modal.Body>
                  <Modal.Footer>
                    <Button
                      variant="outline"
                      isDisabled={busy}
                      onPress={() => setDialog(null)}
                    >
                      取消
                    </Button>
                    <Button
                      variant="danger"
                      isPending={busy}
                      onPress={() => void remove(dialog.item)}
                    >
                      {busy ? '删除中…' : '删除'}
                    </Button>
                  </Modal.Footer>
                </>
              ) : (
                <Editor
                  busy={busy}
                  setBusy={setBusy}
                  item={dialog.kind === 'edit' ? dialog.item : undefined}
                  close={() => setDialog(null)}
                  saved={() =>
                    refresh(
                      dialog.kind === 'edit' ? '修改已保存' : '已创建短链',
                    )
                  }
                />
              )}
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      )}
    </>
  )
}
