import '@tanstack/react-start/server-only'
import { env } from 'cloudflare:workers'
import { config } from './config'
import type { Platform } from './types'

export const platform: Platform = {
  ...config(env),
  database: env.DB,
  ipAddressHeaders: ['cf-connecting-ip'],
  analytics: { kind: 'cloudflare' },
  kv: {
    get: (key) => env.LINKS.get(key),
    put: (key, value) => env.LINKS.put(key, value),
    delete: (key) => env.LINKS.delete(key),
    async list(prefix, cursor) {
      const page = await env.LINKS.list({
        limit: 200,
        prefix,
        ...(cursor ? { cursor } : {}),
      })
      return {
        keys: page.keys.map((k) => k.name),
        ...(page.list_complete ? {} : { cursor: page.cursor }),
      }
    },
  },
}
