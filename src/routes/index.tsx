import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@heroui/react'

export const Route = createFileRoute('/')({ component: Home })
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
