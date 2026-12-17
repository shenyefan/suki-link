import '@tanstack/react-start/server-only'
import { Redis } from '@upstash/redis'
import { z } from 'zod'
import type { KV } from './types'

export function upstash(
  input: Record<string, string | undefined>,
  optional = false,
): KV | null {
  if (optional && !input.KV_REST_API_URL && !input.KV_REST_API_TOKEN)
    return null
  const url = z.url({ protocol: /^https$/ }).parse(input.KV_REST_API_URL)
  const token = z.string().min(1).parse(input.KV_REST_API_TOKEN)
  const redis = new Redis({ url, token, automaticDeserialization: false })
  return {
    get: (key) => redis.get<string>(key),
    async put(key, value) {
      await redis.set(key, value)
    },
    async delete(key) {
      await redis.del(key)
    },
    async list(prefix, cursor = '0') {
      const [next, keys] = await redis.scan(cursor, {
        match: prefix + '*',
        count: 100,
      })
      return { keys, ...(String(next) === '0' ? {} : { cursor: String(next) }) }
    },
  }
}
