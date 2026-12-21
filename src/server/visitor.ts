import { cloakingTitle } from './page-title'
import '@tanstack/react-start/server-only'
import { getLinks } from './links'
import type { LinkRow } from './links'
import { settingsStore } from './settings'
import {
  accessCookie,
  hasAccess,
  verifyPassword,
  passwordRevision,
  projectLink,
  destination,
  resolveRedirect,
} from './redirect'
import { countVisit } from './analytics/count'

async function active(slug: string) {
  const row = await (
    await getLinks()
  ).adapter.findOne<LinkRow>({
    model: 'link',
    where: [{ field: 'slug', value: slug }],
  })
  return row && (!row.expiresAt || row.expiresAt.getTime() > Date.now())
    ? row
    : null
}
export async function unlock(slug: string, password: string) {
  const start = Date.now()
  try {
    const row = await active(slug)
    if (
      !row?.passwordHash ||
      !(await verifyPassword(password, row.passwordHash))
    )
      return null
    const { platform } = await import('#platform')
    const { link } = await (await settingsStore()).read()
    return await accessCookie(
      platform.secret,
      slug,
      await passwordRevision(row.passwordHash),
      platform.baseURL.startsWith('https:'),
      link.passwordTtl,
    )
  } finally {
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, 1000 - (Date.now() - start))),
    )
  }
}
// EO 可能将 HTTPS 请求转发至内部 HTTP 地址。校验公开源，不信任转发头。
export async function validConfirmationOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (
    !origin ||
    origin === 'null' ||
    request.headers.get('sec-fetch-site') === 'cross-site'
  )
    return false
  const { platform } = await import('#platform')
  return origin === platform.baseURL
}

export async function confirmation(
  request: Request,
  slug: string,
  q: string,
  proceed: boolean,
) {
  const row = await active(slug)
  if (!row?.confirm) return null
  const { platform } = await import('#platform')
  const record = await projectLink(row)
  if (
    record.passwordRev &&
    !(await hasAccess(
      request,
      platform.secret,
      slug,
      'confirm:' + record.passwordRev,
    ))
  )
    return null
  if (!proceed) return destination(record, q)
  const { analytics } = platform
  const { redirect } = await (await settingsStore()).read()
  const url = new URL('/' + slug, platform.baseURL)
  url.search = q
  const { confirm, passwordRev, ...approved } = record
  return resolveRedirect(
    new Request(url),
    slug,
    approved,
    { v: 1, status: redirect.status },
    platform.secret,
    (id) => {
      if (analytics.kind === 'database')
        analytics.defer(
          countVisit(id, request.headers, analytics.countryHeader).catch(() =>
            console.error('访问计数失败'),
          ),
        )
    },
    cloakingTitle,
  )
}
