import { PublicStage } from '#/features/visitor/stage'
import { createFileRoute } from '@tanstack/react-router'
import { Button, toast, Form, TextField, Label, Input } from '@heroui/react'
import { usePagePending } from '#/features/use-page-pending'
import { verifyLink } from '#/features/visitor/visitor.functions'
import { slugInput } from '#/features/links/link-input'

export const Route = createFileRoute('/password')({
  validateSearch: (s) => ({
    slug: slugInput.parse(
      typeof s.slug === 'number' || typeof s.slug === 'boolean'
        ? String(s.slug)
        : s.slug,
    ),
    q: typeof s.q === 'string' ? s.q : '',
  }),
  component: Password,
})
function Password() {
  const { slug, q } = Route.useSearch()

  const [busy, setBusy] = usePagePending()
  return (
    <PublicStage caption="PROTECTED">
      <h1>输入访问密码</h1>
      <p className="stage-target" dir="ltr">
        /{slug}
      </p>
      <Form
        className="stage-form"
        validationBehavior="aria"
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          const password = String(new FormData(e.currentTarget).get('password'))
          if (!password) {
            toast.danger('请输入访问密码')
            return
          }
          setBusy(true)
          try {
            if (await verifyLink({ data: { slug, password } })) {
              const url = new URL('/' + slug, location.origin)
              url.search = q
              location.replace(url.href)
              return
            }
            toast.danger('密码不正确或链接已失效')
          } catch {
            toast.danger('验证失败，请稍后重试')
          }
          setBusy(false)
        }}
      >
        <TextField name="password" isRequired>
          <Label>访问密码</Label>
          <Input type="password" autoComplete="current-password" />
        </TextField>

        <Button type="submit" isPending={busy}>
          {busy ? '验证中…' : '验证并继续'}
        </Button>
      </Form>
    </PublicStage>
  )
}
