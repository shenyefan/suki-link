import { createServerFn } from '@tanstack/react-start'
import { adminMiddleware } from '#/lib/session'
import { getLinks } from '#/server/links'
import { settingsStore } from '#/server/settings'
import { exportLinks, importLinks, rebuild } from '#/server/backup'
import { backupChunk, rebuildInput } from './backup-input'

export const downloadBackup = createServerFn({ method: 'POST' })
  .middleware([adminMiddleware])
  .handler(async () => exportLinks((await getLinks()).adapter))
export const uploadBackup = createServerFn({ method: 'POST' })
  .middleware([adminMiddleware])
  .validator(backupChunk)
  .handler(async ({ data }) => {
    const { adapter, kv } = await getLinks()
    return importLinks(
      adapter,
      kv,
      data,
      (await (await settingsStore()).read()).link.reservedSlugs,
    )
  })
export const rebuildKV = createServerFn({ method: 'POST' })
  .middleware([adminMiddleware])
  .validator(rebuildInput)
  .handler(async ({ data }) => {
    const { adapter, kv } = await getLinks()
    return rebuild(adapter, kv, await (await settingsStore()).site(), data)
  })
