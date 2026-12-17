import type { BetterAuthOptions } from 'better-auth'

export type Page = { keys: string[]; cursor?: string }
export interface KV {
  get: (key: string) => Promise<string | null>
  put: (key: string, value: string) => Promise<void>
  delete: (key: string) => Promise<void>
  list: (prefix: string, cursor?: string) => Promise<Page>
}
export interface Platform {
  database: BetterAuthOptions['database']
  baseURL: string
  secret: string
  ipAddressHeaders: string[]
  adminEmails: ReadonlySet<string>
  sukiId: { url: string; clientId: string; clientSecret: string }
  kv: KV | null
  analytics:
    | { kind: 'cloudflare' }
    | { kind: 'teo'; client: (id: string, key: string) => unknown }
    | {
        kind: 'database'
        countryHeader: string | null
        defer: (work: Promise<unknown>) => void
      }
}
