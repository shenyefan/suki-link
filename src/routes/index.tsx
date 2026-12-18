import { createFileRoute } from '@tanstack/react-router'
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
  const navigate = Route.useNavigate()
  return (
    <main>
      <h1>SUKI Link</h1>
      <Button onPress={() => void navigate({ to: '/dashboard' })}>
        进入控制台
      </Button>
    </main>
  )
}
