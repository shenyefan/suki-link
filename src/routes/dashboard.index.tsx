import { createFileRoute } from '@tanstack/react-router'
import { Links, linkPage } from '#/features/links/links'

export const Route = createFileRoute('/dashboard/')({
  loader: async ({ context }) => {
    if (import.meta.env.SSR)
      await context.queryClient.ensureInfiniteQueryData(linkPage('', 'newest'))
  },
  component: Links,
})
