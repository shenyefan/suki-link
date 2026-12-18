import { PublicStage } from '#/features/visitor/stage'
import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@heroui/react'

export const Route = createFileRoute('/expired')({ component: Status })
function Status() {
  const navigate = Route.useNavigate()
  return (
    <PublicStage caption="410">
      <h1>链接已过期</h1>
      <Button onPress={() => void navigate({ to: '/' })}>返回首页</Button>
    </PublicStage>
  )
}
