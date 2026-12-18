import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  availableSlug,
  linkInput,
  normalizeSlug,
  randomSlug,
  RESERVED_SLUGS,
} from '../src/features/links/link-input'
import {
  accessCookie,
  hashPassword,
  projectLink,
  requestSlug,
  resolveRequest,
  verifyPassword,
} from '../src/server/redirect'

const base = 'https://s.example.org'
const secret = 'a'.repeat(40)
const target = 'https://example.org/path?a=1&b=2#part'
const request = (path: string, method = 'GET', cookie = '') =>
  new Request(base + path, { method, headers: { cookie } })
describe('短链规则', () => {
  it('保留所有静态顶层路由与资源目录', () => {
    const tree = readFileSync('src/routeTree.gen.ts', 'utf8')
    const paths = [
      ...tree.matchAll(/fullPath: ['"]\/([a-z0-9]+)(?:\/|['"])/g),
    ].map((m) => m[1])
    expect(paths).toEqual(expect.arrayContaining(['api', 'login', 'dashboard']))
    for (const path of paths) expect(RESERVED_SLUGS.has(path ?? '')).toBe(true)
    expect(normalizeSlug('Assets')).toBeNull()
    expect(normalizeSlug('aBC', ['ABC'])).toBeNull()
  })
  it('校验输入与单段访问路径', () => {
    expect(linkInput.parse({ slug: 'ABC123', url: target }).slug).toBe('abc123')
    for (const slug of ['bad-slug', 'a'.repeat(65), 'API', '⚠', 'K'])
      expect(linkInput.safeParse({ slug, url: target }).success).toBe(false)
    for (const url of [
      'javascript:alert(1)',
      '/relative',
      'http://',
      'https://a/' + 'x'.repeat(2048),
    ])
      expect(linkInput.safeParse({ url }).success).toBe(false)
    expect(
      linkInput.safeParse({ url: target, expiresAt: new Date(0) }).success,
    ).toBe(false)
    expect(requestSlug(request('/%41BC'))).toBe('abc')
    for (const path of ['/a/b', '/bad%', '/dashboard', '/a%2Fb'])
      expect(requestSlug(request(path))).toBeNull()
    expect(requestSlug(request('/abc', 'POST'))).toBeNull()
  })
  it('使用无歧义字母表，遇到冲突重试', async () => {
    expect(randomSlug(32)).toMatch(/^[23456789abcdefghjkmnpqrstuvwxyz]{32}$/)
    let calls = 0
    expect(await availableSlug(async () => ++calls < 3)).toHaveLength(6)
    expect(calls).toBe(3)
  })
})
describe('跳转投影', () => {
  const run = (
    link: unknown,
    req = request('/abc?a=3&a=4'),
    site: unknown = { v: 1, status: 307 },
  ) =>
    resolveRequest(
      req,
      async (key) => JSON.stringify(key === 'c_site' ? site : link),
      secret,
    )
  const record = { id: '1', v: 1, url: target }
  it('处理站点主页、未知版本、过期与查询参数', async () => {
    expect(
      (await run(record, request('/'), { v: 1, homeUrl: target }))?.headers.get(
        'location',
      ),
    ).toBe(target)
    expect((await run({ ...record, v: 2 }))?.headers.get('location')).toBe(
      '/not-found',
    )
    expect(
      (
        await run({ ...record, expiresAt: 0, confirm: true, passwordRev: 'x' })
      )?.headers.get('location'),
    ).toBe('/expired')
    const result = await run({ ...record, forwardQuery: true })
    expect(result?.status).toBe(307)
    expect(result?.headers.get('location')).toBe(
      'https://example.org/path?b=2&a=3&a=4#part',
    )
  })
  it('遮蔽页面转义地址且 HEAD 无正文', async () => {
    const link = {
      ...record,
      cloaking: true,
      url: 'https://example.org/?a="&b=<x>',
    }
    expect(await (await run(link))?.text()).toContain('&quot;&amp;b=&lt;x&gt;')
    expect((await run(link, request('/abc', 'HEAD')))?.body).toBeNull()
  })
  it('摘要不进入 KV，签名绑定密码版本与 slug，密码优先于确认', async () => {
    const passwordHash = await hashPassword('secret')
    expect(await verifyPassword('secret', passwordHash)).toBe(true)
    expect(await verifyPassword('wrong', passwordHash)).toBe(false)
    const link = await projectLink({
      ...record,
      passwordHash,
      confirm: true,
      cloaking: false,
      forwardQuery: false,
    })
    expect(link).not.toHaveProperty('passwordHash')
    const rev = link.passwordRev ?? ''
    expect(rev).toMatch(/^[a-f0-9]{8}$/)
    const cookie = await accessCookie(secret, 'abc', rev, true)
    expect(cookie).toContain('HttpOnly; SameSite=Lax; Secure')
    for (const res of [
      await run(link),
      await run(link, request('/xyz', 'GET', cookie)),
      await run(
        { ...link, passwordRev: 'changed' },
        request('/abc', 'GET', cookie),
      ),
      await run(
        link,
        request(
          '/abc',
          'GET',
          await accessCookie(secret, 'abc', rev, true, -1),
        ),
      ),
    ]) {
      expect(res?.headers.get('location')).toMatch(/^\/password\?/)
      expect(res?.headers.get('Cache-Control')).toBe('no-store')
    }
    expect(
      (await run(link, request('/abc?a=1', 'GET', cookie)))?.headers.get(
        'location',
      ),
    ).toBe('/confirm?slug=abc&q=a%3D1')
  })
})
it('投影损坏或存储中断时拒绝跳转，不计数也不缓存', async () => {
  const count = () => {
    throw new Error('unexpected visit')
  }
  for (const raw of [
    '{',
    JSON.stringify({ v: 1, id: 'a', url: target, passwordRev: '' }),
    JSON.stringify({ v: 1, id: 'a', url: target, expiresAt: 'invalid' }),
    undefined,
  ]) {
    const response = await resolveRequest(
      request('/abc'),
      async (key) => {
        if (raw === undefined) throw new Error('offline')
        return key === 'c_site' ? null : raw
      },
      secret,
      count,
    )
    expect(response?.status).toBe(503)
    expect(response?.headers.has('location')).toBe(false)
    expect(response?.headers.get('cache-control')).toBe('no-store')
  }
})
