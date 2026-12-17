import type {
  CompiledQuery,
  DatabaseConnection,
  Driver,
  QueryResult,
} from 'kysely'

const noTransactions = () => {
  throw new Error('HTTP driver does not support interactive transactions')
}

export type Execute = (
  sql: string,
  args: readonly unknown[],
) => Promise<{
  rows: Array<Record<string, unknown>>
  rowsAffected: number
  lastInsertRowid?: bigint | undefined
}>
export function httpDriver(execute: Execute): Driver {
  const connection: DatabaseConnection = {
    async executeQuery<TRow>({
      sql,
      parameters,
    }: CompiledQuery): Promise<QueryResult<TRow>> {
      const result = await execute(sql, parameters)
      return {
        // Kysely 的查询类型参数由调用方指定。两个 SDK 的返回行均已在边界校验。
        rows: result.rows as Array<TRow>,
        numAffectedRows: BigInt(result.rowsAffected),
        ...(result.lastInsertRowid === undefined
          ? {}
          : { insertId: result.lastInsertRowid }),
      }
    },
    streamQuery() {
      throw new Error('HTTP driver does not support streaming')
    },
  }
  return {
    init: async () => {},
    acquireConnection: async () => connection,
    beginTransaction: noTransactions,
    commitTransaction: noTransactions,
    rollbackTransaction: noTransactions,
    releaseConnection: async () => {},
    destroy: async () => {},
  }
}
