import { createServerFn } from '@tanstack/react-start'
import { adminMiddleware } from '#/lib/session'
import { settingsStore } from '#/server/settings'
import { settingsBatch } from './input'

export const readSettings = createServerFn({ method: 'GET' })
  .middleware([adminMiddleware])
  .handler(async () => (await settingsStore()).read())
export const saveSettings = createServerFn({ method: 'POST' })
  .middleware([adminMiddleware])
  .validator(settingsBatch)
  .handler(async ({ data }) => (await settingsStore()).saveAll(data))
export const checkEdge = createServerFn({ method: 'POST' })
  .middleware([adminMiddleware])
  .handler(async () => (await settingsStore()).edgeStatus())
