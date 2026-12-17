import type { KV, Page } from './types'

type Operation =
  | { op: 'get' | 'delete'; key: string }
  | { op: 'put'; key: string; value: string }
  | { op: 'list'; prefix: string; cursor?: string }
export async function bridgeToken(secret: string) {
  const bytes = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    bytes.encode(secret),
    'HKDF',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: bytes.encode('suki-link'),
      info: bytes.encode('edge-kv-v1'),
    },
    key,
    256,
  )
  return btoa(String.fromCharCode(...new Uint8Array(bits)))
}
export function bridgeKV(
  base: string,
  secret: string,
): KV & { batch: (ops: Operation[]) => Promise<unknown[]> } {
  async function batch(ops: Operation[]): Promise<unknown[]> {
    const res = await fetch(new URL('/api/edge-kv', base), {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + (await bridgeToken(secret)),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(ops),
    })
    if (!res.ok) throw new Error('KV bridge ' + res.status)
    const data: unknown = await res.json()
    if (!Array.isArray(data) || data.length !== ops.length)
      throw new Error('Invalid KV response')
    return data
  }
  return {
    batch,
    async get(key) {
      const [value] = await batch([{ op: 'get', key }])
      if (value !== null && typeof value !== 'string')
        throw new Error('Invalid KV value')
      return value
    },
    async put(key, value) {
      await batch([{ op: 'put', key, value }])
    },
    async delete(key) {
      await batch([{ op: 'delete', key }])
    },
    async list(prefix, cursor) {
      return (
        await batch([{ op: 'list', prefix, ...(cursor ? { cursor } : {}) }])
      )[0] as Page
    },
  }
}
