import { StatusPage } from '#/features/visitor/stage'
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/not-found')({
  component: () => <StatusPage status={404} title="链接不存在" />,
})
