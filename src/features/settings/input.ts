import { z } from 'zod'
import { targetUrl } from '../links/link-input'

export const redirectOptions = z.object({
  status: z.literal([301, 302, 307, 308]).default(302),
  homeUrl: targetUrl.nullable().default(null),
})
export const linkOptions = z.object({
  slugLength: z.number().int().min(4).max(32).default(6),
  reservedSlugs: z
    .array(
      z
        .string()
        .regex(/^[a-z0-9]{1,64}$/i)
        .toLowerCase(),
    )
    .default([]),
  passwordTtl: z.number().int().min(60).max(2592000).default(3600),
})
export const settingsInput = z.discriminatedUnion('key', [
  z.object({ key: z.literal('redirect'), value: redirectOptions }),
  z.object({ key: z.literal('link'), value: linkOptions }),
  z.object({
    key: z.literal('teo'),
    value: z.object({
      secretId: z.string(),
      secretKey: z.string(),
      region: z
        .string()
        .regex(/^[a-z0-9-]+$/)
        .default('ap-guangzhou'),
      zoneId: z.string().nullable(),
    }),
  }),
  z.object({
    key: z.literal('cloudflare'),
    value: z.object({
      zoneId: z.string().regex(/^[a-z0-9]*$/i),
      apiToken: z.string(),
    }),
  }),
])

export const settingsBatch = settingsInput
  .array()
  .min(1)
  .max(3)
  .refine((rows) => new Set(rows.map((r) => r.key)).size === rows.length)
