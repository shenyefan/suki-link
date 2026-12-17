import '@tanstack/react-start/server-only'
import type { Client } from '@edgeone/makers-pg'
import {
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely'
import type { Dialect } from 'kysely'
import { httpDriver } from './http-driver'
import { z } from 'zod'

// Kysely 编译出的单条 SQL 使用一个 JSONB 参数，值只通过 EXECUTE USING 传递。
class MakersCompiler extends PostgresQueryCompiler {
  protected override appendValue(value: unknown) {
    const index = this.numParameters
    this.addParameter(value)
    if (value === null) {
      this.append('NULL')
      return
    }
    let cast = ''
    if (value instanceof Date) cast = '::timestamptz'
    else if (typeof value === 'number') cast = '::bigint'
    else if (typeof value === 'boolean') cast = '::boolean'
    else if (typeof value === 'object') cast = '::jsonb'

    this.append('($1->>' + index + ')' + cast)
  }
}

const resultSchema = z.tuple([
  z.object({
    records: z.array(z.record(z.string(), z.unknown())),
    affected: z.number().int().nonnegative(),
  }),
])

export function makersDialect(client: Pick<Client, 'rpc'>): Dialect {
  return {
    createAdapter: () => new PostgresAdapter(),
    createQueryCompiler: () => new MakersCompiler(),
    createIntrospector: (db) => new PostgresIntrospector(db),
    createDriver: () =>
      httpDriver(async (sql, parameters) => {
        const { data, error } = await client.rpc('suki_query', {
          statement: sql.trim(),
          bindings: parameters,
        })
        if (error) throw new Error('Makers PostgreSQL query failed')
        const [{ records, affected }] = resultSchema.parse(data)
        // Data API 将日期编码为 ISO 字符串。
        for (const row of records) {
          for (const [field, value] of Object.entries(row)) {
            if (typeof value !== 'string') continue
            if (/(At|Expires|Time)$/.test(field)) row[field] = new Date(value)
          }
        }
        return { rows: records, rowsAffected: affected }
      }),
  }
}
