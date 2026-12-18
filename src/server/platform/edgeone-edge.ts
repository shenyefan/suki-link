import { bridgeToken } from './bridge'
import type { KV } from './types'

interface EdgeKV extends Omit<KV, 'list'> {
  list: (options: {
    limit: number
    prefix: string
    cursor?: string
  }) => Promise<{ keys: { name: string }[]; complete: boolean; cursor: string }>
}
declare const links_kv: EdgeKV
export async function onRequest({
  request,
  env,
}: {
  request: Request
  env: { BETTER_AUTH_SECRET?: string }
}) {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  const secret = env.BETTER_AUTH_SECRET
  if (
    !secret ||
    secret.length < 32 ||
    request.headers.get('Authorization') !==
      'Bearer ' + (await bridgeToken(secret))
  )
    return new Response(null, { status: 403 })
  const ops: unknown = await request.json().catch(() => null)
  if (
    !Array.isArray(ops) ||
    !ops.length ||
    ops.length > 50 ||
    !ops.every((item) => {
      if (!item || typeof item !== 'object') return false
      if (item.op === 'list')
        return (
          item.prefix === 'l_' &&
          (item.cursor === undefined || typeof item.cursor === 'string')
        )
      return (
        typeof item.key === 'string' &&
        /^(c_site|l_[a-z0-9]{1,64})$/.test(item.key) &&
        (item.op === 'get' ||
          item.op === 'delete' ||
          (item.op === 'put' && typeof item.value === 'string'))
      )
    })
  )
    return new Response(null, { status: 400 })
  if (typeof links_kv === 'undefined')
    return new Response('KV binding unavailable', { status: 503 })
  try {
    const result: unknown[] = []
    for (const item of ops) {
      switch (item.op) {
        case 'list': {
          const page = await links_kv.list({
            limit: 200,
            prefix: item.prefix,
            cursor: item.cursor ?? '',
          })
          result.push({
            keys: page.keys.map((k) => k.name),
            ...(page.complete ? {} : { cursor: page.cursor }),
          })
          break
        }
        case 'get':
          result.push(await links_kv.get(item.key))
          break
        case 'put':
          await links_kv.put(item.key, item.value)
          result.push(null)
          break
        case 'delete':
          await links_kv.delete(item.key)
          result.push(null)
          break
      }
    }
    return new Response(JSON.stringify(result), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    })
  } catch {
    return new Response('KV operation failed', {
      status: 502,
      headers: { 'Cache-Control': 'no-store' },
    })
  }
}
