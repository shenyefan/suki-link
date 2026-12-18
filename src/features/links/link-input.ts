import { z } from 'zod'
import { normalizeSlug } from './slug'

export { RESERVED_SLUGS, normalizeSlug } from './slug'
const alphabet = '23456789abcdefghjkmnpqrstuvwxyz'
export function randomSlug(length = 6) {
  if (!Number.isInteger(length) || length < 4 || length > 32)
    throw new RangeError('短链长度应为 4–32')
  let slug = ''
  const limit = 256 - (256 % alphabet.length)
  while (slug.length < length) {
    for (const n of crypto.getRandomValues(new Uint8Array(length))) {
      if (n < limit) slug += alphabet.charAt(n % alphabet.length)
      if (slug.length === length) break
    }
  }
  return slug
}
export async function availableSlug(
  exists: (slug: string) => Promise<boolean>,
  length = 6,
  extra: readonly string[] = [],
) {
  for (let i = 0; i < 32; i++) {
    const slug = randomSlug(length)
    if (normalizeSlug(slug, extra) && !(await exists(slug))) return slug
  }
  throw new Error('无法生成可用短链')
}
export const targetUrl = z
  .string()
  .max(2048)
  .regex(/^https?:\/\//i)
  .refine(
    (value) => !/[\p{Cc}\\]/u.test(value) && URL.canParse(value),
    '请输入有效的 HTTP 或 HTTPS 地址',
  )
export const slugInput = z
  .string()
  .refine((v) => normalizeSlug(v) !== null, '短链格式不正确或已保留')
  .toLowerCase()
export const linkFields = z.object({
  slug: slugInput,
  url: targetUrl,
  comment: z.string().nullable().default(null),
  forwardQuery: z.boolean().default(false),
  cloaking: z.boolean().default(false),
  confirm: z.boolean().default(false),
  expiresAt: z.date().nullable().default(null),
})
export const linkInput = linkFields.extend({
  slug: z.union([slugInput, z.literal('')]).default(''),
  password: z.string().min(1).nullable().optional(),
  expiresAt: z
    .date()
    .refine((date) => date.getTime() > Date.now(), '过期时间必须晚于当前时间')
    .nullable()
    .default(null),
})
