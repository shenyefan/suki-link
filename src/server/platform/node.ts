import { config } from './config'
import { upstash } from './upstash'
import '@tanstack/react-start/server-only'
import { postgresDatabase } from './postgres'
import { z } from 'zod'
import type { Platform } from './types'

const env = z
  .object({
    DATABASE_URL: z.string().min(1),
  })
  .parse(process.env)

const settings = config(process.env)
export const platform: Platform = {
  database: postgresDatabase(env.DATABASE_URL),
  // 部署在反向代理之后，由代理写入 X-Forwarded-For。
  ipAddressHeaders: ['x-forwarded-for'],
  ...settings,
  kv: upstash(process.env, true),
  analytics: {
    kind: 'database',
    countryHeader: null,
    defer(work) {
      void work.catch(() => console.error('访问计数失败'))
    },
  },
}
