import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, vi } from 'vitest'
import { getAdapter } from 'better-auth/db/adapter'
import { schemaPlugin } from '../src/lib/schema'
import { linkStore } from '../src/server/links'
import { openDatabase, queryLinks } from '../src/server/database'
import { settings } from '../src/server/settings'
import { exportLinks, importLinks, rebuild } from '../src/server/backup'
import { backupChunk } from '../src/features/links/backup-input'
import { countVisit } from '../src/server/analytics/count'
import { databaseReport, windowFor } from '../src/server/analytics/report'
import { cloudflareReport, edgeReport } from '../src/server/analytics/upstream'
import { middleware } from '../src/server/platform/edgeone-middleware'
import { resolveRequest, accessCookie, hasAccess } from '../src/server/redirect'
import type { Platform, KV } from '../src/server/platform/types'

const secret = 'random-local-secret-'.repeat(3)
const target = 'https://example.org/'
it('queries tied timestamps, round-trips settings and backup, rebuilds KV and aggregates visits', async () => {
  const database = new DatabaseSync(':memory:')
  for (const file of ['0001_initial', '0002_links'])
    database.exec(readFileSync('migrations/' + file + '.sql', 'utf8'))
  const map = new Map<string, string>()
  const kv: KV = {
    get: async (key) => map.get(key) ?? null,
    put: async (k, v) => {
      map.set(k, v)
    },
    delete: async (k) => {
      map.delete(k)
    },
    list: async (prefix) => ({
      keys: [...map.keys()].filter((k) => k.startsWith(prefix)),
    }),
  }
  const platform: Platform = {
    database,
    kv,
    secret,
    baseURL: 'http://localhost:5173',
    ipAddressHeaders: [],
    adminEmails: new Set(),
    sukiId: { url: target, clientId: 'a', clientSecret: 'b' },
    analytics: { kind: 'cloudflare' },
  }
  const db = await openDatabase(database)
  try {
    const adapter = await getAdapter({ database, plugins: [schemaPlugin()] })
    const store = linkStore(adapter, kv)
    const options = settings(adapter, platform)
    const eo = settings(adapter, {
      ...platform,
      analytics: { kind: 'teo', client: () => ({ request: async () => ({}) }) },
    })
    const creds = {
      secretId: 'private-id',
      secretKey: 'private-key',
      zoneId: null,
      region: 'ap-guangzhou',
    }
    await eo.save({ key: 'teo', value: creds })
    expect(await eo.read()).toMatchObject({
      secretId: 'p********d',
      secretKey: 'p*********y',
    })
    await eo.save({
      key: 'teo',
      value: { ...creds, secretId: 'p********d', secretKey: 'p*********y' },
    })
    expect(await eo.credentials()).toMatchObject({
      secretId: 'private-id',
      token: 'private-key',
    })
    await eo.save({
      key: 'teo',
      value: { ...creds, secretId: '***', secretKey: '' },
    })
    expect(await eo.credentials()).toBeNull()
    expect(await eo.read()).toMatchObject({
      secretId: 'p********d',
      secretKey: '',
    })
    expect(
      JSON.stringify(database.prepare('select * from setting').all()),
    ).not.toContain('private-')

    expect(await options.edgeStatus()).toMatchObject({
      provider: 'Cloudflare KV',
      readable: true,
    })
    expect(
      await settings(adapter, { ...platform, kv: null }).edgeStatus(),
    ).toBeNull()
    expect(
      await settings(adapter, {
        ...platform,
        kv: {
          ...kv,
          get: async () => {
            throw new Error('offline')
          },
        },
      }).edgeStatus(),
    ).toMatchObject({ readable: false })
    await options.save({
      key: 'redirect',
      value: { status: 307, homeUrl: target },
    })
    expect(await options.edgeStatus()).toMatchObject({ readable: true })
    map.set('c_site', '{}')
    expect(await options.edgeStatus()).toMatchObject({ readable: true })
    map.set('c_site', await options.site())
    expect(JSON.parse(map.get('c_site') ?? 'null')).toEqual({
      v: 1,
      status: 307,
      homeUrl: target,
    })
    await options.save({
      key: 'cloudflare',
      value: { zoneId: 'test', apiToken: 'hidden-value' },
    })
    await options.save({
      key: 'cloudflare',
      value: { zoneId: 'test2', apiToken: '***' },
    })
    expect((await options.credentials())?.token).toBe('hidden-value')
    expect((await options.read()).apiToken).toBe('h**********e')
    expect(JSON.stringify(await options.read())).not.toContain('hidden-value')
    await options.save({
      key: 'cloudflare',
      value: { zoneId: 'test2', apiToken: '' },
    })
    expect(await options.credentials()).toBeNull()
    expect(
      JSON.stringify(database.prepare('select * from setting').all()),
    ).not.toContain('hidden-value')
    const now = new Date().toISOString()
    const batch = backupChunk.parse({
      format: 'suki-link',
      version: 1,
      exportedAt: now,
      links: [
        ...Array.from({ length: 54 }, (_, i) => ({
          slug: 'test' + i,
          url: target,
          comment: '100% ready',
          createdAt: now,
          updatedAt: now,
        })),
        { slug: 'api', url: target },
        { slug: 'test1', url: target, createdAt: now, updatedAt: now },
      ],
    })
    const imported = await importLinks(adapter, kv, batch, [])
    expect(imported.success).toHaveLength(54)
    expect(imported.skipped).toHaveLength(1)
    expect(imported.failed).toHaveLength(1)
    expect((await exportLinks(adapter)).links).toHaveLength(54)
    for (const sort of ['newest', 'oldest', 'slug'] as const) {
      const page = await queryLinks({ sort, search: '100%' }, db)
      const next = await queryLinks(
        { sort, search: '100%', cursor: page.cursor ?? undefined },
        db,
      )
      expect(page.items).toHaveLength(50)
      expect(
        new Set([...page.items, ...next.items].map((row) => row.id)).size,
      ).toBe(54)
    }
    map.set('l_stale', '{}')
    map.delete('l_test2')
    await rebuild(adapter, kv, await options.site(), { stage: 'write' })
    await rebuild(adapter, kv, await options.site(), { stage: 'clean' })
    expect(map.has('l_stale')).toBe(false)
    expect(map.has('l_test2')).toBe(true)
    const id = (await store.projection('test2'))?.id ?? ''
    const headers = new Headers({
      'x-country': 'ca',
      referer: 'https://ref.example/path',
    })
    const asOf = new Date('2026-12-17T08:30:00Z')
    for (const date of ['2026-12-16T08:59:59Z', '2026-12-16T09:00:00Z', asOf])
      await countVisit(id, headers, 'x-country', db, new Date(date))
    const report = await databaseReport(db, windowFor('24h', asOf))
    expect(report.total).toBe(2)
    expect(report.top.country).toEqual([{ key: 'CA', count: 2 }])
    expect(report.top.links).toEqual([{ key: 'test2', count: 2 }])
    expect(report.series[0]?.count).toBe(1)
    expect(report.series.at(-1)?.count).toBe(1)
    expect(report.top.referrer).toEqual([{ key: 'ref.example', count: 2 }])
    expect(
      (await databaseReport(db, windowFor('24h', asOf), 'test1')).total,
    ).toBe(0)
    for (const range of ['7d', '30d'] as const) {
      const daily = await databaseReport(db, windowFor(range, asOf), 'test2')
      expect(daily.total).toBe(3)
      expect(daily.top.country).toEqual([{ key: 'CA', count: 3 }])
      expect(daily.top.links).toBeUndefined()
    }
  } finally {
    await db.destroy()
  }
}, 30000)
it('runs edge routing, bypasses reserved routes and signs separate confirmation credentials', async () => {
  const request = new Request(target + 'abc', {
    headers: { cookie: await accessCookie(secret, 'abc', '12345678', true) },
  })
  const read = async (k: string) =>
    k === 'c_site'
      ? null
      : JSON.stringify({
          id: 'a',
          v: 1,
          url: target,
          confirm: true,
          passwordRev: '12345678',
        })
  const env = { BETTER_AUTH_SECRET: secret }
  const next = async () => new Response('next')
  vi.stubGlobal('links_kv', { get: read })
  try {
    expect(await (await middleware({ request, next })).text()).toBe('next')
    const result = await middleware({ request, env, next })
    expect(result.headers.get('location')).toMatch(/^\/confirm/)
    const cookie = result.headers.get('set-cookie') ?? ''
    expect(cookie).toContain('Path=/confirm')
    const confirm = new Request(target + 'confirm', { headers: { cookie } })
    expect(await hasAccess(confirm, secret, 'abc', 'confirm:12345678')).toBe(
      true,
    )
    expect(await hasAccess(confirm, secret, 'abc', '12345678')).toBe(false)
    expect(
      await (await middleware({ request: confirm, env, next })).text(),
    ).toBe('next')
    const count = vi.fn()
    await resolveRequest(request, read, secret, count)
    await resolveRequest(
      new Request(target + 'abc', { method: 'HEAD' }),
      async () => JSON.stringify({ v: 1, id: 'a', url: target }),
      secret,
      count,
    )
    expect(count).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
it('normalizes Cloudflare and TEO series without leaking tokens', async () => {
  const time = windowFor('24h')
  const c = {
    region: 'ap-guangzhou',
    zoneId: 'zone',
    secretId: 'id',
    token: 'hidden',
  }
  const date = time.start.toISOString()
  const groups = Object.fromEntries(
    ['series', 'links', 'country', 'referrer', 'browser', 'os', 'device'].map(
      (k) => [
        k,
        [{ count: 3, dimensions: { key: k === 'series' ? date : '/abc' } }],
      ],
    ),
  )
  groups.links?.push(
    { count: 2, dimensions: { key: '/ABC?x=1' } },
    { count: 80, dimensions: { key: '/dashboard' } },
  )
  vi.stubGlobal('fetch', async () =>
    Response.json({ data: { viewer: { zones: [groups] } } }),
  )
  try {
    const cf = await cloudflareReport(time, 'example.org', c)
    expect(cf.total).toBe(3)
    expect(cf.top.links).toEqual([{ key: 'abc', count: 5 }])
    const teo = await edgeReport(
      {
        kind: 'teo',
        client: () => ({
          request: async (action, params) =>
            params.MetricName === 'l7Flow_request_province'
              ? {
                  Data: [
                    {
                      DetailData: [
                        { Key: '22', Value: 2 },
                        { Key: '4', Value: 1 },
                        { Key: '-1', Value: 1 },
                        { Key: '9999', Value: 1 },
                      ],
                    },
                  ],
                }
              : action === 'DescribeTimingL7AnalysisData'
                ? {
                    Data: [
                      {
                        TypeValue: [
                          {
                            MetricName: 'l7Flow_request',
                            Detail: [
                              {
                                Timestamp: time.start.getTime() / 1000,
                                Value: 3,
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  }
                : { Data: [] },
        }),
      },
      time,
      'example.org',
      c,
    )
    await expect(
      edgeReport(
        {
          kind: 'teo',
          client: () => ({
            request: async () => ({ Error: { Message: 'hidden' } }),
          }),
        },
        time,
        'example.org',
        c,
      ),
    ).rejects.toThrow()
    expect(teo.total).toBe(3)
    expect(teo.top.province?.map((p) => p.key)).toEqual([
      '北京',
      '广东',
      '境外',
      '未知地区（9999）',
    ])
    expect(teo.extra.traffic).toEqual({ l7Flow_request: 3 })
    expect(JSON.stringify(teo)).not.toContain('hidden')
  } finally {
    vi.unstubAllGlobals()
  }
})
it('restores settings, links and partially written import chunks on storage errors', async () => {
  const database = new DatabaseSync(':memory:')
  database.exec(readFileSync('migrations/0002_links.sql', 'utf8'))
  const adapter = await getAdapter({ database, plugins: [schemaPlugin()] })
  const map = new Map<string, string>()
  let fail = '',
    offline = false
  const kv: KV = {
    get: async (key) => {
      if (offline) throw new Error('offline')
      return map.get(key) ?? null
    },
    put: async (key, value) => {
      map.set(key, value)
      if (key === fail) {
        fail = ''
        throw new Error('lost acknowledgement')
      }
    },
    delete: async (key) => {
      map.delete(key)
    },
    list: async () => ({ keys: [...map.keys()] }),
  }
  try {
    const store = linkStore(adapter, kv)
    const options = settings(adapter, {
      database,
      kv,
      secret,
      baseURL: target,
      ipAddressHeaders: [],
      adminEmails: new Set(),
      sukiId: { url: target, clientId: 'local', clientSecret: 'local' },
      analytics: { kind: 'cloudflare' },
    })
    const redirect = {
      key: 'redirect',
      value: { status: 307, homeUrl: target },
    } as const
    fail = 'c_site'
    expect(
      await options.saveAll([
        redirect,
        { key: 'cloudflare', value: { zoneId: 'test', apiToken: 'secret' } },
      ]),
    ).toEqual({ error: 'kv_sync_failed' })
    expect(map.has('c_site')).toBe(false)
    expect(database.prepare('select * from setting').all()).toHaveLength(0)
    expect(await options.save(redirect)).toEqual({ ok: true })
    const before = map.get('c_site')
    fail = 'c_site'
    expect(
      await options.save({
        key: 'redirect',
        value: { status: 302, homeUrl: 'https://other.example/' },
      }),
    ).toEqual({ error: 'kv_sync_failed' })
    expect(await options.site()).toBe(before)
    expect(map.get('c_site')).toBe(before)
    const now = new Date().toISOString()
    const chunk = backupChunk.parse({
      format: 'suki-link',
      version: 1,
      exportedAt: now,
      links: ['abc', 'xyz'].map((slug) => ({
        slug,
        url: target,
        createdAt: now,
        updatedAt: now,
      })),
    })
    fail = 'l_xyz'
    expect(await importLinks(adapter, kv, chunk, [])).toMatchObject({
      success: [],
      error: 'kv_sync_failed',
    })
    expect([...map.keys()]).toEqual(['c_site'])
    expect((await exportLinks(adapter)).links).toHaveLength(0)
    database.exec(
      "create trigger reject_xyz before insert on link when new.slug='xyz' begin select raise(abort,'no insert'); end;",
    )
    expect(await importLinks(adapter, kv, chunk, [])).toMatchObject({
      success: [],
      error: 'database_failed',
    })
    expect((await exportLinks(adapter)).links).toHaveLength(0)
    const input = {
      slug: 'abc',
      url: target,
      confirm: false,
      forwardQuery: false,
      cloaking: false,
      expiresAt: null,
      comment: null,
    }
    const saved = await store.save(input)
    if (!('link' in saved)) throw new Error(saved.error)
    const id = saved.link.id
    const original = map.get('l_abc')
    fail = 'l_abc'
    expect(
      await store.save({ ...input, confirm: true, comment: 'changed' }, id),
    ).toEqual({ error: 'kv_sync_failed' })
    expect(await store.read(id)).toEqual(saved.link)
    expect(map.get('l_abc')).toBe(original)
    database.exec(
      "create trigger reject_delete before delete on link begin select raise(abort,'no delete'); end;",
    )
    expect(await store.remove(id)).toEqual({ error: 'database_failed' })
    expect(map.get('l_abc')).toBe(original)
    offline = true
    fail = 'l_abc'
    expect(await store.save({ ...input, confirm: true }, id)).toEqual({
      error: 'rollback_failed',
    })
    expect(await store.read(id)).toEqual(saved.link)
  } finally {
    database.close()
  }
})

it('resolves Pages by name, splits edge function requests and isolates optional failures', async () => {
  const calls: Record<string, unknown>[] = []
  const request = async (action: string, input: Record<string, unknown>) => {
    if (action === 'DescribeZones')
      return { Zones: [{ ZoneName: 'default-pages-zone', ZoneId: 'zone-a' }] }
    if (action === 'DescribeTimingL7AnalysisData')
      return {
        Data: [
          {
            TypeValue: [
              {
                MetricName: 'l7Flow_request',
                Detail: [{ Timestamp: time.start.getTime() / 1000, Value: 7 }],
              },
            ],
          },
        ],
      }
    if (action === 'DescribeTimingFunctionAnalysisData') {
      calls.push(input)
      return {
        Data: [
          {
            TypeValue: [
              {
                MetricName: 'function_requestCount',
                Detail: [
                  {
                    Timestamp: Date.parse(String(input.StartTime)) / 1000,
                    Value: 1,
                  },
                ],
              },
            ],
          },
        ],
      }
    }
    if (input.Interface === 'pages:DescribePagesFunctionsRequestDataByZone')
      return { Result: JSON.stringify({ CloudFunctions: 12, Agent: 3 }) }
    throw new Error('unavailable')
  }
  const time = windowFor('30d')
  const source = { kind: 'teo', client: () => ({ request }) } as const
  const creds = {
    secretId: 'id',
    token: 'key',
    region: 'ap-guangzhou',
    zoneId: 'default-pages-zone',
  }
  const report = await edgeReport(source, time, 'example.org', creds)
  expect(report.total).toBe(7)
  expect(calls).toHaveLength(5)
  for (const call of calls) {
    expect(call.ZoneIds).toEqual(['zone-a'])
    expect(call.Filters).toEqual([
      { Key: 'domain', Value: ['example.org'], Operator: 'equals' },
    ])
    expect(
      Date.parse(String(call.EndTime)) - Date.parse(String(call.StartTime)),
    ).toBeLessThanOrEqual(7 * 86400000)
  }
  expect(report.extra.functions).toEqual({ 请求数: 5 })
  expect(report.extra.cloud).toEqual({ 云函数请求数: 12, 智能体请求数: 3 })
  const single = await edgeReport(source, time, 'example.org', creds, 'abc')
  expect(single.extra.cloud).toBeUndefined()
  expect(single.extra.functions).toBeUndefined()
})
