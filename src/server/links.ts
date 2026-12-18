import { restoreKey, rollback, userWrite } from './write'
import '@tanstack/react-start/server-only'
import type { z } from 'zod'
import { availableSlug, normalizeSlug } from '../features/links/link-input'
import type { linkInput } from '../features/links/link-input'
import { hashPassword, projectLink } from './redirect'
import { getAdapter } from 'better-auth/db/adapter'
import { schemaPlugin } from '#/lib/schema'
import type { KV } from './platform/types'

export type Adapter = Awaited<ReturnType<typeof getAdapter>>
type Input = z.output<typeof linkInput>
export type LinkRow = Omit<Input, 'password'> & {
  id: string
  passwordHash: string | null
  createdAt: Date
  updatedAt: Date
}
export function publicLink({ passwordHash, ...row }: LinkRow) {
  return {
    ...row,
    hasPassword: !!passwordHash,
    password: passwordHash ? '********' : '',
  }
}
function where(field: string, value: string) {
  return [{ field, value }]
}
export function linkStore(adapter: Adapter, kv: KV | null) {
  const find = (field: 'id' | 'slug', value: string) =>
    adapter.findOne<LinkRow>({ model: 'link', where: where(field, value) })
  async function restore(slug: string) {
    if (!kv) return
    const current = await find('slug', slug)
    await restoreKey(
      kv,
      'l_' + slug,
      current ? JSON.stringify(await projectLink(current)) : null,
    )
  }
  function version(row: LinkRow) {
    return [
      ...where('id', row.id),
      { field: 'updatedAt', value: row.updatedAt },
    ]
  }
  return {
    adapter,
    kv,
    async read(id: string) {
      const row = await find('id', id)
      return row ? publicLink(row) : null
    },
    async projection(slug: string) {
      const row = await find('slug', slug)
      return row ? projectLink(row) : null
    },
    save(input: Input, id?: string) {
      return userWrite(async () => {
        const previous = id ? await find('id', id) : null
        if (id && !previous) return { error: 'not_found' } as const
        const settings = await adapter.findOne<{ value: string }>({
          model: 'setting',
          where: where('key', 'link'),
        })
        const options = settings
          ? (JSON.parse(settings.value) as {
              reservedSlugs: string[]
              slugLength: number
            })
          : { reservedSlugs: [], slugLength: 6 }
        const { password, slug: requested, ...fields } = input
        const slug = requested
          ? normalizeSlug(requested, options.reservedSlugs)
          : await availableSlug(
              async (value) => !!(await find('slug', value)),
              options.slugLength,
              options.reservedSlugs,
            )
        if (!slug) return { error: 'reserved_slug' } as const
        if (previous?.slug !== slug && (await find('slug', slug)))
          return { error: 'slug_taken' } as const
        const passwordHash =
          password === undefined ||
          (previous?.passwordHash &&
            (password === '********' || password === '***'))
            ? (previous?.passwordHash ?? null)
            : password === null
              ? null
              : await hashPassword(password)
        const now = new Date(
          Math.max(Date.now(), (previous?.updatedAt.getTime() ?? 0) + 1),
        )
        const data = { ...fields, slug, passwordHash, updatedAt: now }
        let row: LinkRow | null
        try {
          row = previous
            ? await adapter.update<LinkRow>({
                model: 'link',
                where: version(previous),
                update: data,
              })
            : await adapter.create<Omit<LinkRow, 'id'>, LinkRow>({
                model: 'link',
                data: { ...data, createdAt: now },
              })
        } catch (error) {
          // 唯一索引处理两个请求同时通过预查的情况。
          const other = await find('slug', slug)
          if (other && other.id !== previous?.id)
            return { error: 'slug_taken' } as const
          throw error
        }
        if (!row) return { error: 'conflict' } as const
        if (kv) {
          try {
            await kv.put(
              'l_' + row.slug,
              JSON.stringify(await projectLink(row)),
            )
            if (previous && previous.slug !== row.slug)
              await kv.delete('l_' + previous.slug)
          } catch {
            return rollback('kv_sync_failed', async () => {
              const guard = version(row)
              if (previous) {
                const { id: _, createdAt: __, ...update } = previous
                if (
                  (await adapter.updateMany({
                    model: 'link',
                    where: guard,
                    update,
                  })) !== 1
                )
                  throw new Error('conflict')
              } else if (
                (await adapter.deleteMany({ model: 'link', where: guard })) !==
                1
              )
                throw new Error('conflict')
              await Promise.all(
                [...new Set([row.slug, previous?.slug ?? row.slug])].map(
                  restore,
                ),
              )
            })
          }
        }
        return { link: publicLink(row) }
      })
    },
    remove(id: string) {
      return userWrite(async () => {
        const previous = await find('id', id)
        if (!previous) return { error: 'not_found' } as const
        // 避免在 KV 失败时丢失级联删除的访问统计。
        if (kv)
          try {
            await kv.delete('l_' + previous.slug)
          } catch {
            return rollback('kv_sync_failed', () => restore(previous.slug))
          }
        try {
          if (
            (await adapter.deleteMany({
              model: 'link',
              where: version(previous),
            })) !== 1
          )
            return rollback('conflict', () => restore(previous.slug))
        } catch {
          return rollback('database_failed', () => restore(previous.slug))
        }
        return { ok: true } as const
      })
    },
  }
}
// 短链访客只需要数据库适配器，不初始化 OAuth 服务发现。
let store: Promise<Adapter> | undefined
export async function getLinks() {
  const { platform } = await import('#platform')
  store ??= getAdapter({
    database: platform.database,
    plugins: [schemaPlugin()],
  })
  return linkStore(await store, platform.kv)
}
