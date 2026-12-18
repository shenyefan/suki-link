import { restoreKey, rollback, userWrite } from './write'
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
  async function credentials() {
    const key = platform.analytics.kind
    if (key === 'database') return null
    const row = await load(key)
    const encrypted = key === 'teo' ? row.secretKey : row.apiToken
    if (typeof encrypted !== 'string') return null
    try {
      const token = await symmetricDecrypt({
        key: platform.secret,
        data: encrypted,
      })
      return {
        token,
        zoneId: String(row.zoneId ?? ''),
        secretId: String(row.secretId ?? ''),
        region: String(row.region ?? ''),
        functionName: String(row.functionName ?? ''),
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
      const keys = await credentials()
      return {
        link: linkOptions.parse(await load('link')),
        redirect: redirectOptions.parse(await load('redirect')),
        kv: !!platform.kv,
        analytics: platform.analytics.kind,
        configured: !!keys,
        zoneId: keys?.zoneId,
        secretId: keys?.secretId,
        region: keys?.region,
        functionName: keys?.functionName,
      }
    },
    save(input: Settings) {
      return userWrite(async () => {
        const { key } = input
        const value: Record<string, unknown> = { ...input.value }
        if (key === 'teo' || key === 'cloudflare') {
          if (platform.analytics.kind !== key)
            return { error: 'wrong_platform' }
          const field = key === 'teo' ? 'secretKey' : 'apiToken'
          const token = value[field]
          if (typeof token === 'string' && token)
            value[field] = await symmetricEncrypt({
              key: platform.secret,
              data: token,
            })
          else {
            const original = await load(key)
            if (!original[field]) return { error: 'missing_credentials' }
            value[field] = original[field]
          }
        }
        const where = [{ field: 'key', value: key }]
        type Setting = {
          id: string
          value: string
          updatedAt: Date
          key: string
        }
        const old = await adapter.findOne<Setting>({ model: 'setting', where })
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
        if (!row) return { error: 'conflict' }
        const kv = platform.kv
        if (key === 'redirect' && kv) {
          try {
            await kv.put('c_site', await site())
          } catch {
            return rollback('kv_sync_failed', async () => {
              const guard = version(row)
              const n = old
                ? await adapter.updateMany({
                    model: 'setting',
                    where: guard,
                    update: { value: old.value, updatedAt: old.updatedAt },
                  })
                : await adapter.deleteMany({ model: 'setting', where: guard })
              if (n !== 1) throw new Error('conflict')
              await restoreKey(kv, 'c_site', old ? await site() : null)
            })
          }
        }
        return { ok: true }
      })
    },
  }
}
