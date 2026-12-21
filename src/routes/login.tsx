import { PublicStage } from '#/features/visitor/stage'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { Button, toast } from '@heroui/react'
import { useCallback, useEffect, useRef } from 'react'
import { usePagePending } from '#/features/use-page-pending'
import { authClient } from '#/lib/auth-client'
import { returnPath, sessionQuery } from '#/lib/session'

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>) => ({
    ...(search.auto === true || search.auto === 'true' ? { auto: true } : {}),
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
  useEffect(() => {
    if (!search.error) return
    toast.danger(
      search.error === 'invalid_code'
        ? 'SUKI ID 授权码验证失败，请重新登录。'
        : search.error === 'access_denied'
          ? '授权未通过，请重新登录。'
          : '登录未完成，请重试或联系管理员。',
    )
  }, [search.error])
  const [busy, setBusy] = usePagePending()
  const autoStarted = useRef(false)
  const login = useCallback(async () => {
    setBusy(true)

    try {
      const result = await authClient.signIn.social({
        provider: 'suki-id',
        callbackURL: returnPath(search.redirect),
        errorCallbackURL: '/login',
      })
      if (result.error || !result.data.url) throw new Error()
    } catch {
      toast.danger('暂时无法连接 SUKI ID，请稍后重试。')
      setBusy(false)
    }
  }, [search.redirect])

  useEffect(() => {
    if (!search.auto || search.error !== undefined || autoStarted.current)
      return
    autoStarted.current = true
    void login()
  }, [search.auto, search.error, login])

  return (
    <PublicStage caption="SIGN IN">
      <h1>SUKI Link</h1>
      <Button isPending={busy} onPress={login}>
        {busy ? '正在跳转…' : '使用 SUKI ID 登录'}
      </Button>
    </PublicStage>
  )
}
