import { PublicStage } from '#/features/visitor/stage'
import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { serveRedirect } from '#/server/serve-redirect'
import { Button } from '@heroui/react'

export const Route = createFileRoute('/')({
  component: Home,
  server: {
    handlers: {
      GET: async ({ request, next }) =>
        (await serveRedirect(request)) ?? next(),
      HEAD: async ({ request, next }) =>
        (await serveRedirect(request)) ?? next(),
    },
  },
})
function Home() {
  const pending = useRouterState({ select: (s) => s.isLoading })
  const navigate = Route.useNavigate()
  return (
    <PublicStage caption="LINKS">
      <h1>SUKI Link</h1>
      <p>短链接管理与访问统计</p>
      <Button
        isPending={pending}
        onPress={() => void navigate({ to: '/dashboard' })}
      >
        {pending ? '加载中…' : '进入控制台'}
      </Button>
    </PublicStage>
  )
}
