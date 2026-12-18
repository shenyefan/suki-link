import { PublicStage } from '#/features/visitor/stage'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { Button, Card, ErrorMessage } from '@heroui/react'
import { useState } from 'react'
import { authClient } from '#/lib/auth-client'
import { returnPath, sessionQuery } from '#/lib/session'

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>) => ({
    redirect:
      search.redirect === undefined ? undefined : returnPath(search.redirect),
    error: typeof search.error === 'string' ? search.error : undefined,
  }),
  beforeLoad: async ({ context, search }) => {
    if (await context.queryClient.fetchQuery(sessionQuery))
      throw redirect({ href: returnPath(search.redirect) })
  },
  component: Login,
})
function Login() {
  const search = Route.useSearch()
  const [failed, setFailed] = useState(!!search.error)
  const [busy, setBusy] = useState(false)
  async function login() {
    setBusy(true)
    try {
      const result = await authClient.signIn.social({
        provider: 'suki-id',
        callbackURL: returnPath(search.redirect),
        errorCallbackURL: '/login',
      })
      if (result.error) setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <PublicStage caption="SIGN IN">
      <Card>
        <Card.Header>
          <Card.Title>SUKI Link</Card.Title>
        </Card.Header>
        <Card.Content>
          {failed && (
            <ErrorMessage role="alert">
              登录失败，请确认账户有管理权限。
            </ErrorMessage>
          )}
        </Card.Content>
        <Card.Footer>
          <Button isPending={busy} onPress={login}>
            使用 SUKI ID 登录
          </Button>
        </Card.Footer>
      </Card>
    </PublicStage>
  )
}
