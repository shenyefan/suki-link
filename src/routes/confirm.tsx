import { PublicStage } from '#/features/visitor/stage'
import { createFileRoute } from '@tanstack/react-router'
import { Button, Card, Form } from '@heroui/react'
import { getTarget } from '#/features/visitor/visitor.functions'
import { confirmation } from '#/server/visitor'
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
        if (request.headers.get('origin') !== url.origin)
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
  const url = Route.useLoaderData()
  return (
    <PublicStage caption="REDIRECT">
      <Card>
        <Card.Header>
          <Card.Title>{url ? '确认访问' : '链接不可用'}</Card.Title>
        </Card.Header>
        {url && (
          <Card.Content>
            <p className="max-w-md break-all">{url}</p>
            <Form method="post">
              <Button type="submit">继续访问</Button>
            </Form>
          </Card.Content>
        )}
      </Card>
    </PublicStage>
  )
}
