import { createFileRoute, redirect } from '@tanstack/react-router'
import { Button, Card } from '@heroui/react'
import { authClient } from '#/lib/auth-client'
import { sessionQuery, returnPath } from '#/lib/session'

export const Route = createFileRoute('/dashboard')({
  beforeLoad: async ({ context, location }) => {
    const admin = await context.queryClient.fetchQuery(sessionQuery)
    if (!admin)
      throw redirect({
        to: '/login',
        search: { redirect: returnPath(location.href), error: undefined },
      })
    return { admin }
  },
  component: Dashboard,
})
function Dashboard() {
  const { admin } = Route.useRouteContext()
  return (
    <main>
      <Card>
        <Card.Header>
          <Card.Title>链接管理</Card.Title>
        </Card.Header>
        <Card.Content>{admin.email}</Card.Content>
        <Card.Footer>
          <Button
            onPress={async () => {
              await authClient.signOut()
              window.location.replace('/login')
            }}
          >
            退出登录
          </Button>
        </Card.Footer>
      </Card>
    </main>
  )
}
