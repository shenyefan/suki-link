import '@tanstack/react-start/server-only'
import { sql } from 'kysely'
import { getDatabase } from '../database'
import type { DB } from '../database'
import { settingsStore } from '../settings'
import { cloudflareReport, edgeReport } from './upstream'

import { report, windowFor, dimensions } from './series'
import type { Range, Window, Tops } from './series'

export { windowFor } from './series'
export async function databaseReport(db: DB, time: Window, slug?: string) {
  const start = time.start.toISOString()
  let hours = db
    .selectFrom('visitHour')
    .innerJoin('link', 'link.id', 'visitHour.linkId')
    .where('hour', '>=', start.slice(0, 13))
    .where('hour', '<=', time.end.toISOString().slice(0, 13))
  let days = db
    .selectFrom('visitDay')
    .innerJoin('link', 'link.id', 'visitDay.linkId')
    .where('day', '>=', start.slice(0, time.hourly ? 13 : 10))
    .where('day', '<=', time.end.toISOString().slice(0, 13))
  // 旧版本仅按日汇总，不能拆成小时；仅在日视图纳入。
  if (time.hourly) days = days.where(sql<boolean>`length("day") = 13`)
  if (slug) {
    hours = hours.where('slug', '=', slug)
    days = days.where('slug', '=', slug)
  }
  const sum = sql<number>`sum("count")`.as('visits')
  const points = await hours.select(['hour', sum]).groupBy('hour').execute()
  const top: Tops = {}
  for (const dimension of dimensions) {
    const rows = await days
      .where('dimension', '=', dimension)
      .select(['value', sum])
      .groupBy('value')
      .orderBy('visits', 'desc')
      .orderBy('value')
      .limit(100)
      .execute()
    top[dimension] = rows.map((r) => ({
      key: r.value,
      count: Number(r.visits),
    }))
  }
  if (!slug) {
    const rows = await hours
      .select(['slug', sum])
      .groupBy('slug')
      .orderBy('visits', 'desc')
      .orderBy('slug')
      .limit(100)
      .execute()
    top.links = rows.map((r) => ({ key: r.slug, count: Number(r.visits) }))
  }
  return report(
    time,
    points.map((p) => ({ key: p.hour, count: Number(p.visits) })),
    top,
  )
}
export async function analytics(range: Range, slug?: string) {
  try {
    const { platform } = await import('#platform')
    const source = platform.analytics
    const time = windowFor(range)
    const db = await getDatabase()
    if (source.kind === 'database')
      return { source: source.kind, ...(await databaseReport(db, time, slug)) }
    const credentials = await (await settingsStore()).credentials()
    if (!credentials) return { error: 'not_configured' }
    const host = new URL(platform.baseURL).hostname
    const result =
      source.kind === 'cloudflare'
        ? await cloudflareReport(time, host, credentials, slug)
        : await edgeReport(source, time, host, credentials, slug)
    if (result.top.links?.length) {
      const rows = await db
        .selectFrom('link')
        .select('slug')
        .where(
          'slug',
          'in',
          result.top.links.map((p) => p.key),
        )
        .execute()
      const known = new Set(rows.map((r) => r.slug))
      result.top.links = result.top.links
        .filter((p) => known.has(p.key))
        .slice(0, 100)
    }
    return { source: source.kind, ...result }
  } catch {
    return { error: 'analytics_failed' }
  }
}
