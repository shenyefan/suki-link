import { StatusPage } from '#/features/visitor/stage'
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/expired')({
  component: () => <StatusPage status={410} title="链接已过期" />,
})
