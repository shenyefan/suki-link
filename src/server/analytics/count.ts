import '@tanstack/react-start/server-only'
import Bowser from 'bowser'
import { sql } from 'kysely'
import { getDatabase } from '../database'
import type { DB } from '../database'

export async function countVisit(
  linkId: string,
  headers: Headers,
  countryHeader: string | null,
  database?: DB,
  now = new Date(),
) {
  const db = database ?? (await getDatabase())
  const ua = Bowser.parse(headers.get('user-agent') || 'unknown')
  const referrer = URL.parse(headers.get('referer') ?? '')?.hostname ?? ''
  const country = countryHeader
    ? (headers.get(countryHeader)?.toUpperCase() ?? '')
    : ''
  const dims = {
    country: /^[A-Z]{2}$/.test(country) ? country : '',
    referrer,
    device: ua.platform.type ?? 'other',
    browser: ua.browser.name ?? 'other',
    os: ua.os.name ?? 'other',
  }
  const hour = now.toISOString().slice(0, 13)
  await db
    .insertInto('visitHour')
    .values({ id: crypto.randomUUID(), linkId, hour, count: 1 })
    .onConflict((c) =>
      c.columns(['linkId', 'hour']).doUpdateSet({
        count: sql<number>`"visitHour"."count" + excluded."count"`,
      }),
    )
    .execute()
  await db
    .insertInto('visitDay')
    .values(
      Object.entries(dims).map(([dimension, value]) => ({
        id: crypto.randomUUID(),
        linkId,
        day: hour,
        dimension,
        value,
        count: 1,
      })),
    )
    .onConflict((c) =>
      c.columns(['linkId', 'day', 'dimension', 'value']).doUpdateSet({
        count: sql<number>`"visitDay"."count" + excluded."count"`,
      }),
    )
    .execute()
}
