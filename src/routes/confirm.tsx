import { usePagePending } from '#/features/use-page-pending'
import { PublicStage, StatusPage } from '#/features/visitor/stage'
import { createFileRoute } from '@tanstack/react-router'
import { Button, Form } from '@heroui/react'
import { getTarget } from '#/features/visitor/visitor.functions'
import { confirmation, validConfirmationOrigin } from '#/server/visitor'
import { slugInput } from '#/features/links/link-input'

export const Route = createFileRoute('/confirm')({
  validateSearch: (s) => ({
    slug: slugInput.parse(
      typeof s.slug === 'number' || typeof s.slug === 'boolean'
        ? String(s.slug)
        : s.slug,
    ),
    q: typeof s.q === 'string' ? s.q : '',
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getTarget({ data: deps }),
  headers: () => ({ 'Cache-Control': 'no-store' }),
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url)
        if (!(await validConfirmationOrigin(request)))
          return new Response(null, { status: 403 })
        const slug = slugInput.safeParse(url.searchParams.get('slug'))
        if (!slug.success) return new Response(null, { status: 400 })
        const result = await confirmation(
          request,
          slug.data,
          url.searchParams.get('q') ?? '',
          true,
        )
        // 表单确认后用 GET 打开外部地址，避免 307/308 重放 POST。
        if (result instanceof Response && result.headers.has('location'))
          return new Response(null, { status: 303, headers: result.headers })
        return result instanceof Response
          ? result
          : new Response(null, { status: 403 })
      },
    },
  },
  component: Confirm,
})
function Confirm() {
  const [busy, setBusy] = usePagePending()
  const url = Route.useLoaderData()
  if (!url) return <StatusPage status={404} title="链接不可用" />
  return (
    <PublicStage caption="REDIRECT">
      <h1>确认访问</h1>
      <p className="stage-target" dir="ltr">
        {url}
      </p>
      <Form
        method="post"
        onSubmit={(event) => {
          if (busy) event.preventDefault()
          else setBusy(true)
        }}
        className="stage-form"
      >
        <Button type="submit" isPending={busy}>
          {busy ? '正在跳转…' : '继续访问'}
        </Button>
      </Form>
    </PublicStage>
  )
}
