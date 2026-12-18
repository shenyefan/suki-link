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
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  async function login() {
    setBusy(true)
    setFailed(false)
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
          {(failed || search.error) && (
            <ErrorMessage role="alert">
              {failed
                ? '暂时无法连接 SUKI ID，请稍后重试。'
                : search.error === 'invalid_code'
                  ? 'SUKI ID 授权码验证失败，请重新登录。若仍失败，请联系管理员检查客户端配置。'
                  : search.error === 'access_denied'
                    ? '授权未通过，请重新登录。'
                    : '登录未完成，请重试。若仍失败，请联系管理员检查登录配置和账户权限。'}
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
