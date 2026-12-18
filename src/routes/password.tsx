import { PublicStage } from '#/features/visitor/stage'
import { createFileRoute } from '@tanstack/react-router'
import {
  Button,
  Card,
  Form,
  ErrorMessage,
  TextField,
  Label,
  Input,
} from '@heroui/react'
import { useState } from 'react'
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
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <PublicStage caption="PROTECTED">
      <Card>
        <Card.Header>
          <Card.Title>{slug}</Card.Title>
        </Card.Header>
        <Card.Content>
          <Form
            className="grid gap-4"
            onSubmit={async (e) => {
              e.preventDefault()
              const password = String(
                new FormData(e.currentTarget).get('password'),
              )
              setBusy(true)
              try {
                if (await verifyLink({ data: { slug, password } })) {
                  const url = new URL('/' + slug, location.origin)
                  url.search = q
                  location.replace(url.href)
                } else setFailed(true)
              } catch {
                setFailed(true)
              } finally {
                setBusy(false)
              }
            }}
          >
            <TextField name="password" isRequired>
              <Label>访问密码</Label>
              <Input type="password" autoComplete="current-password" />
            </TextField>
            {failed && (
              <ErrorMessage role="alert">密码不正确或链接已失效</ErrorMessage>
            )}
            <Button type="submit" isPending={busy}>
              验证
            </Button>
          </Form>
        </Card.Content>
      </Card>
    </PublicStage>
  )
}
