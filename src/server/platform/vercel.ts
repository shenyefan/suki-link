import { config } from './config'
import { upstash } from './upstash'
import { waitUntil } from '@vercel/functions'
import '@tanstack/react-start/server-only'
import { connect } from '@tursodatabase/serverless'
import { z } from 'zod'
import { libsqlDialect } from './libsql-dialect'
import type { Platform } from './types'

const env = z
  .object({
    TURSO_DATABASE_URL: z
      .url({ protocol: /^(libsql|https)$/ })
      .refine((value) => {
        const url = URL.parse(value)
        return (
          !!url && !url.username && !url.password && !url.search && !url.hash
        )
      }),
    TURSO_AUTH_TOKEN: z.string().min(1),
  })
  .parse(process.env)

const resultSchema = z.tuple([
  z.object({
    rows: z.array(z.record(z.string(), z.unknown())),
    rowsAffected: z.number().int().nonnegative(),
    lastInsertRowid: z.number().int().optional(),
  }),
])

const settings = config(process.env)
export const platform: Platform = {
  database: {
    type: 'sqlite',
    transaction: false,
    dialect: libsqlDialect(async (sql, args) => {
      const db = connect({
        url: env.TURSO_DATABASE_URL,
        authToken: env.TURSO_AUTH_TOKEN,
      })
      try {
        const [result] = resultSchema.parse(
          await db.batch([{ sql, args: [...args] }]),
        )
        return {
          rows: result.rows,
          rowsAffected: /\breturning\b/i.test(sql)
            ? result.rows.length
            : result.rowsAffected,
          ...(result.lastInsertRowid === undefined
            ? {}
            : { lastInsertRowid: BigInt(result.lastInsertRowid) }),
        }
      } catch {
        throw new Error('Turso query failed')
      } finally {
        await db.close()
      }
    }),
  },
  ipAddressHeaders: ['x-forwarded-for'],
  ...settings,
  kv: upstash(process.env),
  analytics: {
    kind: 'database',
    countryHeader: 'x-vercel-ip-country',
    defer: waitUntil,
  },
}
