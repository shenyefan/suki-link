import '@tanstack/react-start/server-only'
import { PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { z } from 'zod'
import type { Platform } from './types'

export function postgresDatabase(
  connectionString: string,
): Platform['database'] {
  const url = z.url({ protocol: /^postgres(ql)?$/ }).parse(connectionString)
  return {
    dialect: new PostgresDialect({ pool: new Pool({ connectionString: url }) }),
    type: 'postgres',
    transaction: true,
  }
}
