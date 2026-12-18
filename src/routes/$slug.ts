import { createFileRoute } from '@tanstack/react-router'
import { serveRedirect } from '#/server/serve-redirect'

async function handle({ request }: { request: Request }) {
  return (await serveRedirect(request)) ?? new Response(null, { status: 404 })
}
export const Route = createFileRoute('/$slug')({
  server: { handlers: { GET: handle, HEAD: handle } },
})
