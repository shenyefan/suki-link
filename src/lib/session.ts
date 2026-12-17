import { createServerFn, createMiddleware } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { queryOptions } from '@tanstack/react-query'
import { currentAdmin } from '#/server/auth'

export const adminMiddleware = createMiddleware({ type: 'function' }).server(
  async ({ next }) => {
    const admin = await currentAdmin(getRequestHeaders())
    if (!admin) throw new Response(null, { status: 403 })
    return next({ context: { admin } })
  },
)
const session = createServerFn({ method: 'GET' }).handler(() =>
  currentAdmin(getRequestHeaders()),
)
export const sessionQuery = queryOptions({
  queryKey: ['admin'],
  queryFn: () => session(),
  staleTime: 0,
  retry: false,
})
export function returnPath(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^\/dashboard(?:[/?#]|$)/.test(value) ||
    value.includes('\\') ||
    /\p{Cc}/u.test(value)
  )
    return '/dashboard'
  const url = new URL(value, 'https://local.invalid')
  return /^\/dashboard(?:\/|$)/.test(url.pathname)
    ? url.pathname + url.search + url.hash
    : '/dashboard'
}
