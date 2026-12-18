import type { KV } from './platform/types'

export async function restoreKey(kv: KV, key: string, value: string | null) {
  if ((await kv.get(key)) === value) return
  if (value === null) await kv.delete(key)
  else await kv.put(key, value)
}

export async function rollback(
  reason: 'database_failed' | 'kv_sync_failed' | 'conflict',
  undo: () => Promise<void>,
) {
  try {
    await undo()
    return { error: reason } as const
  } catch {
    return { error: 'rollback_failed' } as const
  }
}

export async function userWrite<T>(run: () => Promise<T>) {
  try {
    return await run()
  } catch {
    return { error: 'database_failed' } as const
  }
}
