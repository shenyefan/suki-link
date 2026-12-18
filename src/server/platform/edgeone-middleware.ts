import { documentResponse } from '../document-response'
import { requestSlug, resolveRequest } from '../redirect'

declare const links_kv: { get: (key: string) => Promise<string | null> }
export async function middleware({
  request,
  next,
  env,
}: {
  request: Request
  next: () => Promise<Response>
  env?: { BETTER_AUTH_SECRET?: string }
}) {
  const slug = requestSlug(request)
  if (!slug && new URL(request.url).pathname !== '/') return next()
  if (typeof links_kv === 'undefined' || !env?.BETTER_AUTH_SECRET)
    return slug
      ? documentResponse(
          request,
          new Response(null, {
            status: 503,
            headers: { 'Cache-Control': 'no-store' },
          }),
        )
      : next()
  const response = await resolveRequest(
    request,
    (key) => links_kv.get(key),
    env.BETTER_AUTH_SECRET,
  )
  return response ? documentResponse(request, response) : next()
}
