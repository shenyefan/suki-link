import { z } from 'zod'
import { linkFields } from './link-input'

export const backupRow = linkFields.extend({
  passwordHash: z
    .string()
    .regex(/^pbkdf2-sha256\$600000\$[\w-]{22}\$[\w-]{43}$/)
    .nullable()
    .default(null),
  createdAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
  updatedAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
  expiresAt: z.iso
    .datetime({ offset: true })
    .transform((v) => new Date(v))
    .nullable()
    .default(null),
})
export const backupChunk = z.object({
  format: z.literal('suki-link'),
  version: z.literal(1),
  exportedAt: z.iso.datetime({ offset: true }),
  links: z.array(z.unknown()).max(100),
  offset: z.number().int().min(0).default(0),
})
export const rebuildInput = z.object({
  stage: z.enum(['write', 'clean']),
  cursor: z.string().optional(),
})
