import { SearchContext } from '#/features/search'
import { Editor } from '#/features/links/editor'
import type { Item } from '#/features/links/links'
import {
  SearchX,
  CircleAlert,
  ChartLine,
  ChevronsUpDown,
  Link2,
  LogOut,
  LoaderCircle,
  PanelLeft,
  Search,
  Settings2,
  ArrowUpRight,
} from 'lucide-react'
import {
  createFileRoute,
  redirect,
  Outlet,
  useRouterState,
} from '@tanstack/react-router'
import {
  Avatar,
  Breadcrumbs,
  Button,
  Drawer,
  EmptyState,
  Dropdown,
  Kbd,
  Link,
  ListBox,
  Modal,
  SearchField,
  Skeleton,
  Separator,
  Tooltip,
  toast,
} from '@heroui/react'
import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { usePagePending } from '#/features/use-page-pending'
import { ThemeMenu } from '#/features/theme'
import { listLinks } from '#/features/links/links.functions'
import { authClient } from '#/lib/auth-client'
import { sessionQuery, returnPath } from '#/lib/session'

export const Route = createFileRoute('/dashboard')({
  beforeLoad: async ({ context, location }) => {
    const admin = await context.queryClient.ensureQueryData({
      ...sessionQuery,
      revalidateIfStale: true,
    })
    if (!admin) {
      context.queryClient.clear()
      throw redirect({
        to: '/login',
        search: { redirect: returnPath(location.href), error: undefined },
      })
    }
    return { admin }
  },
  component: Dashboard,
})
const pages = [
  { path: '/dashboard', label: '链接管理', icon: Link2 },
  { path: '/dashboard/analytics', label: '访问统计', icon: ChartLine },
  { path: '/dashboard/settings', label: '系统设置', icon: Settings2 },
] as const
function Dashboard() {
  const { admin } = Route.useRouteContext()
  const navigate = Route.useNavigate()
  const path = useRouterState({
    select: (s) =>
      (s.matches.at(-1)?.pathname ?? s.location.pathname).replace(/\/$/, ''),
  })
  const [loggingOut, setLoggingOut] = usePagePending()
  const [saving, setSaving] = useState(false)
  const target = useRouterState({
    select: (s) => (s.isLoading ? s.location.pathname : null),
  })
  const [rail, setRail] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [filter, setFilter] = useState('')
  const [editing, setEditing] = useState<Item | null>(null)
  const client = useQueryClient()
  const [palette, setPalette] = useState(false)

  function toggle() {
    if (matchMedia('(max-width: 800px)').matches) setDrawer((v) => !v)
    else
      setRail((v) => {
        document.cookie =
          'suki_rail=' +
          (v ? '0' : '1') +
          '; Path=/dashboard; Max-Age=31536000; SameSite=Lax'
        return !v
      })
  }
  useEffect(() => {
    setRail(document.cookie.split('; ').includes('suki_rail=1'))
    const media = matchMedia('(max-width: 800px)')
    const resize = () => setDrawer(false)
    function shortcut(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing) return
      const key = e.key.toLowerCase()
      if (!['b', 'k'].includes(key)) return
      e.preventDefault()
      if (
        document.querySelector('[role=dialog]') &&
        !document.querySelector('.commands')
      )
        return
      if (key === 'b') toggle()
      else setPalette((v) => !v)
    }
    media.addEventListener('change', resize)
    window.addEventListener('keydown', shortcut)
    return () => {
      media.removeEventListener('change', resize)
      window.removeEventListener('keydown', shortcut)
    }
  }, [])
  function go(to: (typeof pages)[number]['path']) {
    if (target === to) return
    setDrawer(false)
    setPalette(false)
    setFilter('')
    void navigate({ to, search: { slug: undefined } })
  }
  const active = pages.find((p) => p.path === path) ?? pages[0]
  function sidebar(compact: boolean) {
    return (
      <div className="side-body">
        <Link href="/" className="brand" aria-label="SUKI Link 首页">
          <img width="31" height="31" src="/favicon.svg" alt="" />
          {!compact && <span>SUKI Link</span>}
        </Link>
        <Button
          variant="outline"
          className="quick"
          aria-label="搜索页面或链接"
          onPress={() => {
            setDrawer(false)
            setPalette(true)
          }}
        >
          <Search />
          {!compact && (
            <>
              快速搜索
              <Kbd>
                <Kbd.Content>⌘ K</Kbd.Content>
              </Kbd>
            </>
          )}
        </Button>
        {!compact && <div className="nav-label">工作区</div>}
        <nav aria-label="工作区">
          {pages.map(({ path: to, label, icon: Icon }) => (
            <Tooltip key={to} isDisabled={!compact} delay={100}>
              <Button
                aria-label={label}
                aria-current={path === to ? 'page' : false}
                variant="ghost"
                isPending={target === to}
                onPress={() => go(to)}
              >
                {path === to && (
                  <motion.span
                    layoutId={drawer ? 'drawer-active' : 'nav-active'}
                    className="nav-active"
                    transition={{ type: 'spring', stiffness: 410, damping: 38 }}
                  />
                )}
                {target === to ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <Icon />
                )}
                {!compact && <span>{label}</span>}
              </Button>
              <Tooltip.Content placement="right">{label}</Tooltip.Content>
            </Tooltip>
          ))}
        </nav>
        <div className="profile-wrap">
          <Separator />
          <Dropdown>
            <Button
              className="profile"
              variant="ghost"
              isPending={loggingOut}
              aria-label={loggingOut ? '正在退出登录' : '账户菜单'}
            >
              {loggingOut ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  {!compact && '正在退出…'}
                </>
              ) : (
                <>
                  <Avatar size="sm">
                    <Avatar.Image
                      src={admin.image ?? undefined}
                      alt=""
                      referrerPolicy="no-referrer"
                      loading="eager"
                      decoding="async"
                    />
                    <Avatar.Fallback>
                      {(admin.name || admin.email)[0]?.toUpperCase()}
                    </Avatar.Fallback>
                  </Avatar>
                  {!compact && (
                    <>
                      <span className="profile-info">
                        {admin.name || '管理员'}
                        <small>{admin.email}</small>
                      </span>
                      <ChevronsUpDown />
                    </>
                  )}
                </>
              )}
            </Button>
            <Dropdown.Popover>
              <Dropdown.Menu
                aria-label="账户菜单"
                onAction={async () => {
                  if (loggingOut) return
                  setLoggingOut(true)
                  const notice = toast('正在退出登录…')
                  try {
                    const r = await authClient.signOut()
                    if (r.error) throw new Error()
                    location.replace('/login')
                  } catch {
                    toast.close(notice)
                    setLoggingOut(false)
                    toast.danger('退出失败，请重试')
                  }
                }}
              >
                <Dropdown.Item
                  id="logout"
                  variant="danger"
                  textValue="退出登录"
                >
                  <LogOut />
                  退出登录
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        </div>
      </div>
    )
  }
  return (
    <div className="console" data-rail={rail}>
      <aside>{sidebar(rail)}</aside>
      <Drawer.Backdrop isOpen={drawer} onOpenChange={setDrawer}>
        <Drawer.Content placement="left" className="mobile-side">
          <Drawer.Dialog aria-label="工作区导航">
            <Drawer.CloseTrigger aria-label="关闭导航" />
            {sidebar(false)}
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
      <div className="workspace">
        <header className="topbar">
          <Button
            isIconOnly
            variant="ghost"
            aria-label="切换侧栏"
            onPress={toggle}
          >
            <PanelLeft />
          </Button>
          <Separator orientation="vertical" />
          <Breadcrumbs>
            <Breadcrumbs.Item onPress={() => go('/dashboard')}>
              控制台
            </Breadcrumbs.Item>
            <Breadcrumbs.Item>{active.label}</Breadcrumbs.Item>
          </Breadcrumbs>
          <div className="grow" />
          <Button
            isIconOnly
            className="mobile-search"
            variant="ghost"
            aria-label="快速搜索"
            onPress={() => setPalette(true)}
          >
            <Search />
          </Button>
          <ThemeMenu />
        </header>
        <main>
          <motion.div
            key={path}
            initial={false}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
          >
            <SearchContext.Provider
              value={{
                filter,
                clear: () => setFilter(''),
                open: () => setPalette(true),
              }}
            >
              <Outlet />
            </SearchContext.Provider>
          </motion.div>
        </main>
      </div>
      {palette && (
        <Commands
          initial={path === '/dashboard' ? filter : ''}

          close={() => setPalette(false)}
          go={go}
          showAll={(value) => {
            go('/dashboard')
            setFilter(value)
          }}
          edit={(row) => {
            setPalette(false)
            setEditing(row)
          }}
        />
      )}
      {editing && (
        <Modal.Backdrop
          isOpen
          onOpenChange={(open) => {
            if (!open && !saving) setEditing(null)
          }}
        >
          <Modal.Container placement="center" className="p-3">
            <Modal.Dialog className="link-dialog">
              {!saving && <Modal.CloseTrigger aria-label="关闭" />}
              <Modal.Header>
                <Modal.Heading>
                  <Link2 />
                  编辑链接
                </Modal.Heading>
              </Modal.Header>
              <Editor
                busy={saving}
                setBusy={setSaving}
                item={editing}
                close={() => setEditing(null)}
                saved={() => {
                  setEditing(null)
                  toast('修改已保存')
                  void client.invalidateQueries({ queryKey: ['links'] })
                }}
              />
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      )}
    </div>
  )
}
function Commands({
  initial,

  close,
  go,
  showAll,
  edit,
}: {
  initial: string

  close: () => void
  go: (to: (typeof pages)[number]['path']) => void
  showAll: (search: string) => void
  edit: (row: Item) => void
}) {
  const [text, setText] = useState(initial)
  const [search, setSearch] = useState(initial)
  const term = text.trim()
  useEffect(() => {
    const timer = setTimeout(() => setSearch(term), 180)
    return () => clearTimeout(timer)
  }, [term])
  const query = useQuery({
    queryKey: ['links', 'quick', search],
    queryFn: () => listLinks({ data: { search, sort: 'newest' } }),
    enabled: !!search,
    retry: false,
  })
  const loading = term !== search || query.isLoading
  const results = pages
    .filter((p) => p.label.includes(term))
    .map((p) => ({
      key: p.path,
      label: p.label,
      detail: '页面',
      icon: p.icon,
      action: () => go(p.path),
    }))
  const matches = term && !loading ? (query.data?.items ?? []) : []
  const items = [
    ...results,
    ...matches.slice(0, 6).map((row) => ({
      key: row.id,
      label: '/' + row.slug,
      detail: [row.comment, row.url].filter(Boolean).join(' · '),
      icon: Link2,
      action: () => edit(row),
    })),
  ]
  return (
    <Modal.Backdrop
      isOpen
      onOpenChange={(v) => {
        if (!v) close()
      }}
    >
      <Modal.Container placement="center">
        <Modal.Dialog className="commands" aria-label="快速搜索">
          <SearchField
            autoFocus
            aria-label="搜索页面或链接"
            value={text}
            onChange={setText}
            onSubmit={() => {
              if (term) showAll(term)
            }}
          >
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input
                maxLength={2048}
                placeholder="搜索页面、短码、目标地址或备注…"
              />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
          <Modal.Body>
            {items.length ? (
              <ListBox
                aria-label="结果"
                items={items}
                onAction={(key) => items.find((i) => i.key === key)?.action()}
              >
                {(item) => (
                  <ListBox.Item id={item.key} textValue={item.label}>
                    <item.icon />
                    <span className="min-w-0 grow">
                      <strong className="block truncate">{item.label}</strong>
                      <small className="block truncate">{item.detail}</small>
                    </span>
                    <ArrowUpRight />
                  </ListBox.Item>
                )}
              </ListBox>
            ) : loading ? (
              <div aria-label="正在搜索" className="grid gap-2 p-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-12 rounded-lg" />
                ))}
              </div>
            ) : (
              <EmptyState className="quick-empty">
                {query.isError ? <CircleAlert /> : <SearchX />}
                <strong>
                  {query.isError
                    ? '搜索暂时不可用'
                    : '没有找到匹配的页面或链接'}
                </strong>
                {query.isError ? (
                  <Button
                    variant="outline"
                    isPending={query.isFetching}
                    onPress={() => void query.refetch({ cancelRefetch: false })}
                  >
                    {query.isFetching ? '搜索中…' : '重新搜索'}
                  </Button>
                ) : (
                  <Button variant="ghost" onPress={() => setText('')}>
                    清空关键词
                  </Button>
                )}
              </EmptyState>
            )}
            {matches.length > 0 && (
              <Button variant="secondary" onPress={() => showAll(term)}>
                查看全部匹配链接
                <ArrowUpRight />
              </Button>
            )}
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  )
}
