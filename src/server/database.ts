import '@tanstack/react-start/server-only'
import { createKyselyAdapter } from '@better-auth/kysely-adapter'
import { sql, PostgresAdapter } from 'kysely'
import type { Kysely } from 'kysely'
import type { z } from 'zod'
import type { listInput } from '#/features/links/list-input'
import type { Platform } from './platform/types'
import { publicLink } from './links'
import type { LinkRow } from './links'

type Tables = {
  link: Omit<LinkRow, 'createdAt' | 'updatedAt' | 'expiresAt'> & {
    createdAt: string | number | Date
    updatedAt: string | number | Date
    expiresAt: string | number | Date | null
  }
  visitHour: { id: string; linkId: string; hour: string; count: number }
  visitDay: {
    id: string
    linkId: string
    day: string
    dimension: string
    value: string
    count: number
  }
}
export type DB = Kysely<Tables>
export async function openDatabase(
  database: Platform['database'],
): Promise<DB> {
  const { kysely } = await createKyselyAdapter({ database })
  if (!kysely) throw new Error('Database unavailable')
  return kysely
}
let cached: Promise<DB> | undefined
export function getDatabase() {
  return (cached ??= import('#platform').then(({ platform }) =>
    openDatabase(platform.database),
  ))
}
export async function queryLinks(
  { cursor, search, sort }: z.output<typeof listInput>,
  database?: DB,
) {
  const db = database ?? (await getDatabase())
  let query = db.selectFrom('link').selectAll()
  if (search) {
    const pattern = '%' + search.toLowerCase().replace(/[!%_]/g, '!$&') + '%'
    query = query.where((eb) =>
      eb.or(
        ['slug', 'url', 'comment'].map(
          (field) =>
            sql<boolean>`lower(${sql.ref(field)}) like ${pattern} escape '!'`,
        ),
      ),
    )
  }
  if (sort === 'slug') {
    if (cursor) query = query.where('slug', '>', cursor.slug)
    query = query.orderBy('slug')
  } else {
    const dir = sort === 'newest' ? 'desc' : 'asc'
    const op = dir === 'desc' ? '<' : '>'
    if (cursor) {
      const timestamp =
        db.getExecutor().adapter instanceof PostgresAdapter
          ? new Date(cursor.createdAt)
          : cursor.createdAt
      query = query.where((eb) =>
        eb.or([
          eb('createdAt', op, timestamp),
          eb.and([eb('createdAt', '=', timestamp), eb('id', op, cursor.id)]),
        ]),
      )
    }
    query = query.orderBy('createdAt', dir).orderBy('id', dir)
  }
  const rows = await query.limit(51).execute()
  const last = rows.length > 50 ? rows[49] : undefined
  return {
    items: rows.slice(0, 50).map((row) =>
      publicLink({
        ...row,
        confirm: !!row.confirm,
        cloaking: !!row.cloaking,
        forwardQuery: !!row.forwardQuery,
        createdAt: new Date(row.createdAt),
        updatedAt: new Date(row.updatedAt),
        expiresAt: row.expiresAt === null ? null : new Date(row.expiresAt),
      }),
    ),
    cursor: last
      ? {
          id: last.id,
          slug: last.slug,
          createdAt:
            last.createdAt instanceof Date
              ? last.createdAt.toISOString()
              : last.createdAt,
        }
      : null,
  }
}
