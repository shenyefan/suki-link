import { Kysely } from 'kysely'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { PGlite } from '@electric-sql/pglite'
import { onRequest } from '../src/server/platform/edgeone-edge'
import { bridgeKV } from '../src/server/platform/bridge'
import { config } from '../src/server/platform/config'
import { createAuth } from '../src/lib/auth'
import { upstash } from '../src/server/platform/upstash'

const secret = '0123456789abcdef'.repeat(3)
const base = 'http://localhost:5173'
const options = {
  BETTER_AUTH_URL: base,
  BETTER_AUTH_SECRET: secret,
  SUKI_ID_URL: 'https://id.example.org',
  SUKI_ID_CLIENT_ID: 'test',
  SUKI_ID_CLIENT_SECRET: 'local',
  ADMIN_EMAILS: ' Admin@example.org ',
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
describe('P0', () => {
  it('requires complete credentials', () => {
    expect(() => config({ ...options, ADMIN_EMAILS: '' })).toThrow()
    expect(upstash({}, true)).toBeNull()
    expect(() => upstash({ KV_REST_API_TOKEN: 'token' }, true)).toThrow()
    expect(() => upstash({})).toThrow()
  })
  it('executes signed batches and rejects invalid requests before writing', async () => {
    const data = new Map<string, string>()
    vi.stubGlobal('links_kv', {
      get: (key: string) => data.get(key) ?? null,
      put: (key: string, value: string) => data.set(key, value),
      delete: (key: string) => data.delete(key),
      list: () => ({
        keys: Array.from(data.keys(), (name) => ({ name })),
        complete: true,
      }),
    })
    vi.stubGlobal('fetch', (url: URL, init: RequestInit) =>
      onRequest({
        request: new Request(url, init),
        env: { BETTER_AUTH_SECRET: secret },
      }),
    )
    const kv = bridgeKV(base, secret)
    await expect(bridgeKV(base, secret + 'x').get('l_a')).rejects.toThrow('403')
    await expect(
      kv.batch([
        { op: 'put', key: 'l_a', value: '{}' },
        { op: 'delete', key: 'user' },
      ]),
    ).rejects.toThrow('400')
    expect(data.size).toBe(0)
    expect(
      await kv.batch([
        { op: 'put', key: 'l_a', value: '{}' },
        { op: 'get', key: 'l_a' },
      ]),
    ).toEqual([null, '{}'])
    expect(await kv.list('l_')).toEqual({ keys: ['l_a'] })
    await kv.delete('l_a')
    expect(await kv.get('l_a')).toBeNull()
  })
  it('starts SUKI ID authorization with S256 and the registered callback', async () => {
    const db = new DatabaseSync(':memory:')
    try {
      db.exec(readFileSync('migrations/0001_initial.sql', 'utf8'))
      const issuer = options.SUKI_ID_URL
      vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
        if (String(input) === issuer + '/token')
          return Response.json({
            access_token: 'local-token',
            token_type: 'Bearer',
            expires_in: 3600,
          })
        if (String(input) === issuer + '/userinfo')
          return Response.json({
            sub: 'local-id',
            name: 'Admin',
            email: 'admin@example.org',
            email_verified: true,
          })
        expect(String(input)).toBe(
          issuer + '/api/auth/.well-known/openid-configuration',
        )
        return Response.json({
          issuer,
          id_token_signing_alg_values_supported: ['RS256'],
          authorization_endpoint: issuer + '/authorize',
          token_endpoint: issuer + '/token',
          userinfo_endpoint: issuer + '/userinfo',
          jwks_uri: issuer + '/jwks',
        })
      })
      const auth = createAuth({
        ...config(options),
        ipAddressHeaders: [],
        database: db,
        analytics: { kind: 'cloudflare' },
        kv: null,
      })
      const res = await auth.handler(
        new Request(base + '/api/auth/sign-in/social', {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: base },
          body: JSON.stringify({
            provider: 'suki-id',
            callbackURL: '/dashboard',
          }),
        }),
      )
      const response = await res.json<{ url: string }>()
      expect(res.status, JSON.stringify(response)).toBe(200)
      const url = new URL(response.url)
      expect(url.origin).toBe(issuer)
      expect(url.searchParams.get('redirect_uri')).toBe(
        base + '/api/auth/callback/suki-id',
      )
      expect(url.searchParams.get('code_challenge_method')).toBe('S256')
      expect(url.searchParams.get('scope')?.split(' ')).toEqual(
        expect.arrayContaining(['email', 'profile', 'openid']),
      )
      const cookie = res.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; ')
      const callback = new URL(base + '/api/auth/callback/suki-id')
      callback.searchParams.set('state', url.searchParams.get('state') ?? '')
      callback.searchParams.set('code', 'local-code')
      const returned = await auth.handler(
        new Request(callback, { headers: { cookie } }),
      )
      expect(returned.headers.get('location')).toMatch(/\/dashboard$/)
      const loggedIn = returned.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; ')
      expect(
        (
          await auth.api.getSession({
            headers: new Headers({ cookie: loggedIn }),
          })
        )?.user.email,
      ).toBe('admin@example.org')
    } finally {
      db.close()
    }
  })
  it('creates core tables in PostgreSQL', async () => {
    const db = new PGlite()
    try {
      await db.exec(
        'create role anon;create role authenticated;create role service_role;',
      )
      await db.exec(
        readFileSync('migrations/postgres/0001_initial.sql', 'utf8'),
      )
      expect((await db.query('select * from "rateLimit"')).rows).toEqual([])
      await db.exec(readFileSync('migrations/edgeone/suki_query.sql', 'utf8'))
      await db.exec(
        'grant select,insert,update,delete on all tables in schema public to service_role;set role anon;',
      )
      await expect(
        db.query("select * from public.suki_query('select 1','[]')"),
      ).rejects.toThrow('permission denied')
      await db.exec('set role service_role')
      expect(
        (
          await db.query(
            "select * from public.suki_query('select 1 as n','[]')",
          )
        ).rows,
      ).toMatchObject([{ records: [{ n: 1 }] }])
      for (const [key, value] of Object.entries(options)) vi.stubEnv(key, value)
      vi.stubEnv('MY_PG_URL', 'https://test.example.com/rest/v1')
      vi.stubEnv('MY_PG_SECRET_KEY', 'sk_test')
      vi.stubGlobal(
        'fetch',
        async (input: RequestInfo | URL, init: RequestInit) => {
          const request = new Request(input, init)
          expect(request.url).toBe(
            'https://test.example.com/rest/v1/rpc/suki_query',
          )
          const { statement, bindings } = await request.json<{
            statement: string
            bindings: unknown[]
          }>()
          const result = await db.query(
            'select * from public.suki_query($1,$2::jsonb)',
            [statement, JSON.stringify(bindings)],
          )
          return Response.json(result.rows)
        },
      )
      const { platform } = await import('../src/server/platform/edgeone')
      const auth = createAuth(platform)
      const { internalAdapter } = await auth.$context
      const admin = await internalAdapter.createUser(
        { name: "O'Brien", email: 'admin@example.org', emailVerified: true },
        { method: 'oauth' },
      )
      expect((await internalAdapter.findUserById(admin.id))?.name).toBe(
        "O'Brien",
      )
    } finally {
      await db.close()
    }
  }, 30000)
  it('checks the allowlist before creating an account and persists sessions', async () => {
    const db = new DatabaseSync(':memory:')
    db.exec(readFileSync('migrations/0001_initial.sql', 'utf8'))
    try {
      const auth = createAuth({
        ...config(options),
        ipAddressHeaders: [],
        database: db,
        analytics: { kind: 'cloudflare' },
        kv: null,
      })
      const { internalAdapter } = await auth.$context
      const user = {
        name: 'Admin',
        emailVerified: true,
        email: 'admin@example.org',
      }
      expect(
        await internalAdapter.createUser(
          {
            ...user,
            email: 'other@example.org',
          },
          { method: 'oauth' },
        ),
      ).toBeFalsy()
      const admin = await internalAdapter.createUser(user, { method: 'oauth' })
      const session = await internalAdapter.createSession(admin.id)
      expect(
        (await internalAdapter.findSession(session.token))?.user.email,
      ).toBe(user.email)
      expect(db.prepare('select email from user').all()).toEqual([
        { email: user.email },
      ])
    } finally {
      db.close()
    }
  })
})
it('sends bound values to the Marketplace Turso endpoint', async () => {
  for (const [key, value] of Object.entries(options)) vi.stubEnv(key, value)
  vi.stubEnv('KV_REST_API_URL', 'https://redis.example.org')
  vi.stubEnv('KV_REST_API_TOKEN', 'test')

  vi.stubEnv('TURSO_DATABASE_URL', 'libsql://test.turso.io')
  vi.stubEnv('TURSO_AUTH_TOKEN', 'test-token')
  const send = vi.fn(async (input: RequestInfo | URL, init: RequestInit) => {
    const req = new Request(input, init)
    expect(req.url).toBe('https://test.turso.io/v3/pipeline')
    expect(req.headers.get('authorization')).toBe('Bearer test-token')
    expect(await req.json()).toMatchObject({
      requests: [
        {
          type: 'batch',
          batch: {
            steps: [
              {
                stmt: { args: [{ type: 'text', value: 'admin@example.org' }] },
              },
            ],
          },
        },
        { type: 'get_autocommit' },
      ],
    })
    return Response.json({
      baton: null,
      results: [
        {
          type: 'ok',
          response: {
            type: 'batch',
            result: {
              step_results: [
                {
                  cols: [{ name: 'count' }],
                  rows: [[{ type: 'integer', value: '2' }]],
                },
              ],
              step_errors: [null],
            },
          },
        },
        {
          type: 'ok',
          response: { type: 'get_autocommit', is_autocommit: true },
        },
      ],
    })
  })
  vi.stubGlobal('fetch', send)
  const { platform } = await import('#/server/platform/vercel')

  const db = platform.database
  if (!db || !('dialect' in db)) throw new Error('Expected Turso dialect')
  const client = new Kysely<{ user: { email: string } }>({
    dialect: db.dialect,
  })
  try {
    const result = await client
      .selectFrom('user')
      .select((eb) => eb.fn.countAll().as('count'))
      .where('email', '=', 'admin@example.org')
      .executeTakeFirstOrThrow()
    expect(Number(result.count)).toBe(2)
    expect(send).toHaveBeenCalledTimes(1)
  } finally {
    await client.destroy()
  }
  const waitUntil = vi.fn()
  vi.stubGlobal(Symbol.for('@vercel/request-context'), {
    get: () => ({ waitUntil }),
  })
  if (platform.analytics.kind !== 'database')
    throw new Error('Expected database statistics')
  const work = Promise.resolve('counted')
  platform.analytics.defer(work)
  expect(waitUntil).toHaveBeenCalledWith(work)
})
