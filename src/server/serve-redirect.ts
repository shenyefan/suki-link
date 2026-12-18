import '@tanstack/react-start/server-only'
import { resolveRequest, requestSlug } from './redirect'
import { getLinks } from './links'
import { settingsStore } from './settings'
import { countVisit } from './analytics/count'

export async function serveRedirect(request: Request) {
  const home = new URL(request.url).pathname === '/'
  if (!home && !requestSlug(request)) return null
  const { platform } = await import('#platform')
  const { analytics, kv } = platform
  if (analytics.kind === 'teo')
    return home ? null : new Response(null, { status: 503 })
  const read = async (key: string) => {
    if (kv) return kv.get(key)
    if (key === 'c_site') return (await settingsStore()).site()
    return JSON.stringify(await (await getLinks()).projection(key.slice(2)))
  }
  return resolveRequest(request, read, platform.secret, (id) => {
    if (analytics.kind === 'database')
      analytics.defer(
        countVisit(id, request.headers, analytics.countryHeader).catch(() =>
          console.error('访问计数失败'),
        ),
      )
  })
}
