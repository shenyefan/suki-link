import { decodeHTML } from 'entities'

type TitleFetch = (url: URL, signal: AbortSignal) => Promise<Response>

async function readTitle(
  url: URL,
  signal: AbortSignal,
  titleFetch: TitleFetch,
) {
  for (let i = 0; i < 4; i++) {
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.port ||
      url.username ||
      url.password ||
      !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname) ||
      /\.(?:local|internal|localhost|lan|home)$/i.test(url.hostname)
    )
      return null
    const response = await titleFetch(url, signal)
    const location = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel()
      url = new URL(location, url)
      continue
    }
    if (
      !response.ok ||
      !/^text\/html\b/i.test(response.headers.get('content-type') ?? '')
    ) {
      await response.body?.cancel()
      return null
    }
    const reader = response.body?.getReader()
    if (!reader) return null
    const decoder = new TextDecoder()
    let html = '',
      left = 65536
    try {
      while (left > 0) {
        const { done, value } = await reader.read()
        if (done) break
        html += decoder.decode(value.subarray(0, left), { stream: true })
        left -= value.length
        if (/<\/title\s*>|<\/head\s*>/i.test(html)) break
      }
    } finally {
      await reader.cancel()
    }
    const title = html.match(/<title\b[^>]*>([^<]*)<\/title\s*>/i)?.[1]
    return title
      ? decodeHTML(title).replace(/\s+/g, ' ').trim().slice(0, 256) || null
      : null
  }
  return null
}
export async function pageTitle(target: string, titleFetch: TitleFetch) {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        controller.abort()
        resolve(null)
      }, 3000)
    })
    return await Promise.race([
      readTitle(new URL(target), controller.signal, titleFetch),
      timeout,
    ])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export function cachedTitle(titleFetch: TitleFetch) {
  const cache = new Map<string, { title: string | null; until: number }>()
  return async (target: string) => {
    const entry = cache.get(target)
    if (entry && entry.until > Date.now()) return entry.title
    const title = await pageTitle(target, titleFetch)
    cache.delete(target)
    if (cache.size >= 256) cache.delete(cache.keys().next().value!)
    cache.set(target, { title, until: Date.now() + (title ? 300000 : 30000) })
    return title
  }
}
