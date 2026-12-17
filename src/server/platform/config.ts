import '@tanstack/react-start/server-only'
import { z } from 'zod'

const origin = z
  .url({ protocol: /^https?$/ })
  .refine((v) => new URL(v).origin === v.replace(/\/$/, ''))
  .transform((v) => new URL(v).origin)
const common = z.object({
  BETTER_AUTH_URL: origin,
  BETTER_AUTH_SECRET: z.string().min(32),
  SUKI_ID_URL: origin,
  SUKI_ID_CLIENT_ID: z.string().trim().min(1),
  SUKI_ID_CLIENT_SECRET: z.string().min(1),
  ADMIN_EMAILS: z
    .string()
    .transform((v) => v.split(',').map((s) => s.trim().toLowerCase()))
    .pipe(z.array(z.email()).min(1)),
})
export function config(input: unknown) {
  const env = common.parse(input)
  return {
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    adminEmails: new Set(env.ADMIN_EMAILS),
    sukiId: {
      url: env.SUKI_ID_URL,
      clientId: env.SUKI_ID_CLIENT_ID,
      clientSecret: env.SUKI_ID_CLIENT_SECRET,
    },
  }
}
