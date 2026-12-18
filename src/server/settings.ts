import { restoreKey, rollback } from './write'
import '@tanstack/react-start/server-only'
import { symmetricEncrypt, symmetricDecrypt } from 'better-auth/crypto'
import type { z } from 'zod'
import { linkOptions, redirectOptions } from '#/features/settings/input'
import type { settingsInput } from '#/features/settings/input'
import type { Adapter } from './links'
import type { Platform } from './platform/types'
import { getLinks } from './links'

type Settings = z.output<typeof settingsInput>
export async function settingsStore() {
  const { platform } = await import('#platform')
  return settings((await getLinks()).adapter, platform)
}
export function settings(adapter: Adapter, platform: Platform) {
  async function load(key: string) {
    const row = await adapter.findOne<{ value: string }>({
      model: 'setting',
      where: [{ field: 'key', value: key }],
    })
    return row ? (JSON.parse(row.value) as Record<string, unknown>) : {}
  }
  async function site() {
    const { status, homeUrl } = redirectOptions.parse(await load('redirect'))
    return JSON.stringify({ v: 1, status, ...(homeUrl ? { homeUrl } : {}) })
  }
  async function masked(value: unknown, id = false) {
    if (typeof value !== 'string' || !value) return ''
    try {
      const chars = Array.from(
        id && !value.startsWith('enc:')
          ? value
          : await symmetricDecrypt({
              key: platform.secret,
              data: id ? value.slice(4) : value,
            }),
      )
      return chars.length > 2
        ? chars[0] + '*'.repeat(chars.length - 2) + chars.at(-1)
        : '*'.repeat(chars.length)
    } catch {
      return '********'
    }
  }
  async function credentials() {
    const key = platform.analytics.kind
    if (key === 'database') return null
    const row = await load(key)
    const encrypted = key === 'teo' ? row.secretKey : row.apiToken
    if (
      !encrypted ||
      typeof encrypted !== 'string' ||
      !(key === 'teo' ? row.secretId : row.zoneId)
    )
      return null
    try {
      const token = await symmetricDecrypt({
        key: platform.secret,
        data: encrypted,
      })
      return {
        token,
        zoneId: String(row.zoneId ?? ''),
        secretId:
          typeof row.secretId === 'string' && row.secretId.startsWith('enc:')
            ? await symmetricDecrypt({
                key: platform.secret,
                data: row.secretId.slice(4),
              })
            : String(row.secretId ?? ''),
        region: String(row.region ?? ''),
      }
    } catch {
      return null
    }
  }
  return {
    site,
    credentials,
    async edgeStatus() {
      if (!platform.kv) return null
      const provider =
        platform.analytics.kind === 'teo'
          ? 'EdgeOne KV'
          : platform.analytics.kind === 'cloudflare'
            ? 'Cloudflare KV'
            : 'Upstash Redis'
      let readable = true
      try {
        // 保留路径不会分配给用户。键不存在也代表读取请求已成功。
        await platform.kv.get('l_dashboard')
      } catch {
        readable = false
      }
      return { provider, readable, checkedAt: Date.now() }
    },
    async read() {
      const kind = platform.analytics.kind
      const row: Record<string, unknown> =
        kind === 'database' ? {} : await load(kind)
      return {
        link: linkOptions.parse(await load('link')),
        redirect: redirectOptions.parse(await load('redirect')),
        kv: !!platform.kv,
        analytics: platform.analytics.kind,
        configured:
          kind === 'teo'
            ? !!(row.secretId && row.secretKey)
            : !!(row.zoneId && row.apiToken),
        zoneId: String(row.zoneId ?? ''),
        region: String(row.region ?? ''),
        secretId: await masked(row.secretId, true),
        secretKey: await masked(row.secretKey),
        apiToken: await masked(row.apiToken),
      }
    },
    save(input: Settings) {
      return saveAll([input])
    },
    saveAll,
  }
  async function saveAll(inputs: Settings[]) {
    if (
      inputs.some(
        ({ key }) =>
          key !== 'link' &&
          key !== 'redirect' &&
          key !== platform.analytics.kind,
      )
    )
      return { error: 'wrong_platform' } as const
    const actions: Array<() => Promise<void>> = []
    async function undo() {
      let failed = false
      for (const action of actions.reverse())
        try {
          await action()
        } catch {
          failed = true
        }
      if (failed) throw new Error('rollback')
    }
    try {
      // KV 同步放在最后，失败时按相反顺序撤销所有写入。
      for (const input of [...inputs].sort(
        (a, b) => Number(a.key === 'redirect') - Number(b.key === 'redirect'),
      )) {
        const { key } = input
        const value: Record<string, unknown> = { ...input.value }
        const where = [{ field: 'key', value: key }]
        type Setting = {
          id: string
          value: string
          updatedAt: Date
          key: string
        }
        const old = await adapter.findOne<Setting>({ model: 'setting', where })
        const original: Record<string, unknown> = old
          ? JSON.parse(old.value)
          : {}
        if (key === 'teo' || key === 'cloudflare') {
          for (const field of key === 'teo'
            ? ['secretKey', 'secretId']
            : ['apiToken']) {
            const token = value[field]
            if (
              token === '***' ||
              (token &&
                original[field] &&
                token === (await masked(original[field], field === 'secretId')))
            )
              value[field] = original[field] ?? null
            else if (typeof token === 'string' && token)
              value[field] =
                (field === 'secretId' ? 'enc:' : '') +
                (await symmetricEncrypt({ key: platform.secret, data: token }))
            else value[field] = null
          }
        }
        if (old?.value === JSON.stringify(value)) continue
        const data = {
          value: JSON.stringify(value),
          updatedAt: new Date(
            Math.max(Date.now(), (old?.updatedAt.getTime() ?? 0) + 1),
          ),
        }
        const version = (row: Setting) => [
          { field: 'id', value: row.id },
          { field: 'updatedAt', value: row.updatedAt },
        ]
        const row = old
          ? await adapter.update<Setting>({
              model: 'setting',
              where: version(old),
              update: data,
            })
          : await adapter.create<Omit<Setting, 'id'>, Setting>({
              model: 'setting',
              data: { key, ...data },
            })
        if (!row) return rollback('conflict', undo)

        const kv = key === 'redirect' ? platform.kv : null
        actions.push(async () => {
          const guard = version(row)
          const n = old
            ? await adapter.updateMany({
                model: 'setting',
                where: guard,
                update: { value: old.value, updatedAt: old.updatedAt },
              })
            : await adapter.deleteMany({ model: 'setting', where: guard })
          if (n !== 1) throw new Error('conflict')

          if (kv) await restoreKey(kv, 'c_site', old ? await site() : null)
        })
        if (kv)
          try {
            await kv.put('c_site', await site())
          } catch {
            return rollback('kv_sync_failed', undo)
          }
      }
      return { ok: true } as const
    } catch {
      return rollback('database_failed', undo)
    }
  }
}
