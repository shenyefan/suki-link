import { PublicStage } from '#/features/visitor/stage'
import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@heroui/react'

export const Route = createFileRoute('/not-found')({ component: Status })
function Status() {
  const navigate = Route.useNavigate()
  return (
    <PublicStage caption="404">
      <h1>链接不存在</h1>
      <Button onPress={() => void navigate({ to: '/' })}>返回首页</Button>
    </PublicStage>
  )
}
