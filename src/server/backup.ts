import { restoreKey, rollback } from './write'
import '@tanstack/react-start/server-only'
import type { z } from 'zod'
import { backupRow } from '#/features/links/backup-input'
import type { backupChunk, rebuildInput } from '#/features/links/backup-input'
import { normalizeSlug } from '#/features/links/slug'
import { projectLink } from './redirect'
import type { Adapter, LinkRow } from './links'
import type { KV } from './platform/types'

type Mutation =
  { op: 'put'; key: string; value: string } | { op: 'delete'; key: string }
async function flush(kv: KV, ops: Mutation[]) {
  for (let i = 0; i < ops.length; i += 50) {
    const batch = ops.slice(i, i + 50)
    if (kv.batch) await kv.batch(batch)
    else {
      const results = await Promise.allSettled(
        batch.map((item) =>
          item.op === 'put'
            ? kv.put(item.key, item.value)
            : kv.delete(item.key),
        ),
      )
      if (results.some((r) => r.status === 'rejected'))
        throw new Error('kv_sync_failed')
    }
  }
}
async function projection(row: LinkRow): Promise<Mutation> {
  return {
    op: 'put',
    key: 'l_' + row.slug,
    value: JSON.stringify(await projectLink(row)),
  }
}
async function page(adapter: Adapter, cursor?: string) {
  return adapter.findMany<LinkRow>({
    model: 'link',
    limit: 200,
    sortBy: { field: 'slug', direction: 'asc' },
    where: cursor ? [{ field: 'slug', operator: 'gt', value: cursor }] : [],
  })
}
export async function exportLinks(adapter: Adapter) {
  const links = []
  let cursor: string | undefined
  for (;;) {
    const rows = await page(adapter, cursor)
    for (const row of rows)
      links.push({
        slug: row.slug,
        url: row.url,
        comment: row.comment,
        passwordHash: row.passwordHash,
        confirm: row.confirm,
        cloaking: row.cloaking,
        forwardQuery: row.forwardQuery,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        expiresAt: row.expiresAt?.toISOString() ?? null,
      })
    if (rows.length < 200) break
    cursor = rows.at(-1)?.slug
  }
  return {
    format: 'suki-link',
    version: 1,
    exportedAt: new Date().toISOString(),
    links,
  }
}
type Summary = { index: number; slug: string; url: string; reason?: string }
export async function importLinks(
  adapter: Adapter,
  kv: KV | null,
  input: z.output<typeof backupChunk>,
  reserved: string[],
) {
  const success: Summary[] = [],
    skipped: Summary[] = [],
    failed: Summary[] = []
  const inserted: LinkRow[] = []
  let phase: 'database_failed' | 'kv_sync_failed' = 'database_failed'
  try {
    for (const [i, item] of input.links.entries()) {
      const result = backupRow.safeParse(item)
      const summary = {
        index: input.offset + i + 1,
        slug:
          item &&
          typeof item === 'object' &&
          'slug' in item &&
          typeof item.slug === 'string'
            ? item.slug
            : '',
        url:
          item &&
          typeof item === 'object' &&
          'url' in item &&
          typeof item.url === 'string'
            ? item.url
            : '',
      }
      if (!result.success || !normalizeSlug(result.data.slug, reserved)) {
        failed.push({ ...summary, reason: 'invalid_link' })
        continue
      }
      const data = result.data
      const exists = () =>
        adapter.findOne({
          model: 'link',
          where: [{ field: 'slug', value: data.slug }],
        })
      if (await exists()) {
        skipped.push(summary)
        continue
      }
      try {
        const row = await adapter.create<typeof data, LinkRow>({
          model: 'link',
          data,
        })
        success.push(summary)
        inserted.push(row)
      } catch {
        if (await exists()) skipped.push(summary)
        else throw new Error('insert_failed')
      }
    }
    if (kv) {
      phase = 'kv_sync_failed'
      await flush(kv, await Promise.all(inserted.map(projection)))
    }
  } catch {
    const result = await rollback(phase, async () => {
      let incomplete = false
      for (const row of inserted) {
        try {
          const count = await adapter.deleteMany({
            model: 'link',
            where: [
              { field: 'id', value: row.id },
              { field: 'updatedAt', value: row.updatedAt },
            ],
          })
          if (count !== 1) {
            incomplete = true
            continue
          }
          if (kv && phase === 'kv_sync_failed')
            await restoreKey(kv, 'l_' + row.slug, null)
        } catch {
          incomplete = true
        }
      }
      if (incomplete) throw new Error('rollback_failed')
    })
    const accounted = new Set([...skipped, ...failed].map((item) => item.index))
    for (const [i, item] of input.links.entries()) {
      const index = input.offset + i + 1
      if (accounted.has(index)) continue
      const parsed = backupRow.safeParse(item)
      failed.push({
        index,
        slug: parsed.data?.slug ?? '',
        url: parsed.data?.url ?? '',
        reason: result.error,
      })
    }
    return { success: [], skipped, failed, ...result }
  }
  return { success, skipped, failed }
}
export async function rebuild(
  adapter: Adapter,
  kv: KV | null,
  site: string,
  { stage, cursor }: z.output<typeof rebuildInput>,
) {
  if (!kv) return { error: 'no_kv' }
  try {
    if (stage === 'write') {
      if (!cursor) await kv.put('c_site', site)
      const rows = await page(adapter, cursor)
      await flush(kv, await Promise.all(rows.map(projection)))
      return rows.length === 200
        ? { stage, cursor: rows.at(-1)?.slug, processed: rows.length }
        : { stage: 'clean', processed: rows.length }
    }
    const keys = await kv.list('l_', cursor)
    const stale: Mutation[] = []
    for (let i = 0; i < keys.keys.length; i += 50) {
      const part = keys.keys
        .slice(i, i + 50)
        .filter((k) => /^l_[a-z0-9]{1,64}$/.test(k))
      if (!part.length) continue
      const rows = await adapter.findMany<{ slug: string }>({
        model: 'link',
        where: [
          { field: 'slug', operator: 'in', value: part.map((k) => k.slice(2)) },
        ],
        select: ['slug'],
        limit: part.length,
      })
      const known = new Set(rows.map((row) => 'l_' + row.slug))
      for (const key of part)
        if (!known.has(key)) stale.push({ op: 'delete', key })
    }
    await flush(kv, stale)
    return {
      stage: keys.cursor ? 'clean' : 'done',
      cursor: keys.cursor,
      processed: keys.keys.length,
      deleted: stale.length,
    }
  } catch {
    return { error: 'kv_sync_failed' }
  }
}
