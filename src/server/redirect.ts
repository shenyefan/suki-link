import { normalizeSlug } from '../features/links/slug'
// 仅使用 Web API，同时供云函数和边缘运行时调用。
const encoder = new TextEncoder()
function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}
function decode(value: string) {
  return Uint8Array.from(
    atob(value.replaceAll('-', '+').replaceAll('_', '/')),
    (c) => c.charCodeAt(0),
  )
}
const iterations = 600000
async function passwordKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      key,
      256,
    ),
  )
}
export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return [
    'pbkdf2-sha256',
    iterations,
    encode(salt),
    encode(await passwordKey(password, salt)),
  ].join('$')
}
export const passwordPattern = /^pbkdf2-sha256\$600000\$[\w-]{22}\$[\w-]{43}$/
export async function verifyPassword(password: string, hash: string) {
  if (!passwordPattern.test(hash)) return false
  const [, , salt = '', digest = ''] = hash.split('$')
  const actual = await passwordKey(password, decode(salt))
  const expected = decode(digest)
  let mismatch = 0
  for (const [i, byte] of actual.entries())
    mismatch |= byte ^ (expected[i] ?? 0)
  return mismatch === 0
}
export async function passwordRevision(hash: string) {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(hash))
  return Array.from(new Uint8Array(bytes, 0, 4), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
}
async function signingKey(secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    'HKDF',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: encoder.encode('suki-link'),
      info: encoder.encode('password-access-v1'),
    },
    key,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify'],
  )
}
export async function accessCookie(
  secret: string,
  slug: string,
  rev: string,
  secure: boolean,
  ttl = 3600,
  confirmation = false,
) {
  const expiry = Math.floor(Date.now() / 1000) + ttl
  const signature = await crypto.subtle.sign(
    'HMAC',
    await signingKey(secret),
    encoder.encode([slug, rev, expiry].join('|')),
  )
  return (
    (confirmation ? 'sc_' : 'sl_') +
    slug +
    '=' +
    expiry +
    '.' +
    encode(new Uint8Array(signature)) +
    '; Path=/' +
    (confirmation ? 'confirm' : slug) +
    '; Max-Age=' +
    ttl +
    '; HttpOnly; SameSite=Lax' +
    (secure ? '; Secure' : '')
  )
}
export async function hasAccess(
  request: Request,
  secret: string,
  slug: string,
  rev: string,
) {
  const prefix = (rev.startsWith('confirm:') ? 'sc_' : 'sl_') + slug + '='
  const value = request.headers
    .get('cookie')
    ?.split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(prefix))
    ?.slice(prefix.length)
  if (!value || !/^\d{1,12}\.[\w-]{43}$/.test(value)) return false
  const [expiry, signature = ''] = value.split('.')
  if (Number(expiry) <= Date.now() / 1000) return false
  const bytes = decode(signature)
  return (
    encode(bytes) === signature &&
    crypto.subtle.verify(
      'HMAC',
      await signingKey(secret),
      bytes,
      encoder.encode([slug, rev, expiry].join('|')),
    )
  )
}
export type RedirectRecord = {
  v: number
  id: string
  url: string
  expiresAt?: number
  passwordRev?: string
  forwardQuery?: true
  cloaking?: true
  confirm?: true
}
export type Site = { v: 1; status: 301 | 302 | 307 | 308; homeUrl?: string }
export function destination(
  record: Pick<RedirectRecord, 'url' | 'forwardQuery'>,
  search: string,
) {
  if (!record.forwardQuery || !search) return record.url
  const url = new URL(record.url)
  const incoming = new URLSearchParams(search)
  for (const key of new Set(incoming.keys())) url.searchParams.delete(key)
  for (const [key, value] of incoming) url.searchParams.append(key, value)
  return url.href
}
function redirect(location: string, status = 302) {
  return new Response(null, {
    status,
    headers: {
      location: location.startsWith('/') ? location : new URL(location).href,
      'Cache-Control': 'no-store',
    },
  })
}
function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}
export async function resolveRedirect(
  request: Request,
  slug: string,
  record: RedirectRecord | null,
  site: Site | null,
  secret: string,
  success?: (id: string) => void,
  getTitle?: (target: string) => Promise<string | null>,
) {
  if (
    !record ||
    record.v !== 1 ||
    !/^https?:\/\//i.test(record.url) ||
    !URL.canParse(record.url)
  )
    return redirect('/not-found')
  if (record.expiresAt !== undefined && record.expiresAt <= Date.now())
    return redirect('/expired')
  const search = new URL(request.url).search.slice(1)
  const params = new URLSearchParams({ slug, q: search })
  if (
    record.passwordRev &&
    !(await hasAccess(request, secret, slug, record.passwordRev))
  )
    return redirect('/password?' + params)
  if (record.confirm) {
    const response = redirect('/confirm?' + params)
    if (record.passwordRev) {
      const token = request.headers
        .get('cookie')
        ?.split(';')
        .map((v) => v.trim())
        .find((v) => v.startsWith('sl_' + slug + '='))
      const remaining =
        Number(token?.split('=')[1]?.split('.')[0]) -
        Math.floor(Date.now() / 1000)
      response.headers.append(
        'Set-Cookie',
        await accessCookie(
          secret,
          slug,
          'confirm:' + record.passwordRev,
          new URL(request.url).protocol === 'https:',
          Math.min(remaining, 300),
          true,
        ),
      )
    }
    return response
  }
  if (request.method === 'GET') success?.(record.id)
  const target = destination(record, search)
  if (record.cloaking) {
    const url = new URL(target)
    // 只抓取已保存的地址，避免把访客透传的参数用于服务器请求。
    const title =
      request.method === 'GET' &&
      url.origin !== new URL(request.url).origin &&
      !request.headers.has('x-suki-title-fetch')
        ? await getTitle?.(record.url)
        : null
    const html = `<!doctype html><meta charset="utf-8"><title>${escapeHtml(title || url.hostname)}</title><meta name="viewport" content="width=device-width,initial-scale=1"><iframe style="position:fixed;inset:0;width:100%;height:100%;border:0" src="${escapeHtml(target)}"></iframe>`
    return new Response(request.method === 'HEAD' ? null : html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  }
  return redirect(target, site?.v === 1 ? site.status : 302)
}

export function requestSlug(request: Request) {
  if (!['GET', 'HEAD'].includes(request.method)) return null
  const path = new URL(request.url).pathname
  try {
    return normalizeSlug(decodeURIComponent(path.slice(1)))
  } catch {
    return null
  }
}
export async function projectLink(row: {
  id: string
  url: string
  expiresAt?: Date | null
  passwordHash?: string | null
  cloaking: boolean
  forwardQuery: boolean
  confirm: boolean
}): Promise<RedirectRecord> {
  return {
    v: 1,
    id: row.id,
    url: row.url,
    ...(row.expiresAt ? { expiresAt: row.expiresAt.getTime() } : {}),
    ...(row.passwordHash
      ? { passwordRev: await passwordRevision(row.passwordHash) }
      : {}),
    ...(row.cloaking ? { cloaking: true } : {}),
    ...(row.forwardQuery ? { forwardQuery: true } : {}),
    ...(row.confirm ? { confirm: true } : {}),
  }
}
function validTarget(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^https?:\/\//i.test(value) &&
    URL.canParse(value)
  )
}

function decodeSite(raw: string | null): Site | null {
  if (raw === null) return null
  const site = JSON.parse(raw)
  if (site === null) return null
  if (site.v === 1 && site.status === undefined) site.status = 302
  if (
    site?.v !== 1 ||
    ![301, 302, 307, 308].includes(site.status) ||
    (site.homeUrl !== undefined && !validTarget(site.homeUrl))
  )
    throw new Error('Invalid site projection')
  return site
}

function decodeLink(raw: string | null): RedirectRecord | null {
  if (raw === null || raw === 'null') return null
  const link = JSON.parse(raw)
  if (link?.v !== 1) return null
  if (
    typeof link.id !== 'string' ||
    !link.id ||
    !validTarget(link.url) ||
    (link.passwordRev !== undefined &&
      (typeof link.passwordRev !== 'string' || !link.passwordRev)) ||
    (link.expiresAt !== undefined && !Number.isFinite(link.expiresAt)) ||
    ['confirm', 'forwardQuery', 'cloaking'].some(
      (key) => link[key] !== undefined && typeof link[key] !== 'boolean',
    )
  )
    throw new Error('Invalid link projection')
  return link
}

export async function resolveRequest(
  request: Request,
  read: (key: string) => Promise<string | null>,
  secret: string,
  success?: (id: string) => void,
  getTitle?: (target: string) => Promise<string | null>,
) {
  const url = new URL(request.url)
  const home = url.pathname === '/' && ['GET', 'HEAD'].includes(request.method)
  const slug = requestSlug(request)
  if (!home && !slug) return null
  let site: Site | null
  let link: RedirectRecord | null
  try {
    const [raw, config] = await Promise.all([
      slug ? read('l_' + slug) : null,
      read('c_site'),
    ])
    site = decodeSite(config)
    link = decodeLink(raw)
  } catch {
    return new Response(null, {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' },
    })
  }
  if (!slug) return site?.homeUrl ? redirect(site.homeUrl) : null
  return resolveRedirect(request, slug, link, site, secret, success, getTitle)
}
