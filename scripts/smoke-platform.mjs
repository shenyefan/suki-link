// 仅调用本机构建产物。用本地 discovery 和测试配置验证匿名访问与路由守卫。
import { createServer } from 'node:http'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
const target = process.argv[2]
const server = createServer((req, res) => {
  if (req.url === '/api/auth/.well-known/openid-configuration') {
    res.setHeader('Content-Type', 'application/json')
    res.end(
      JSON.stringify({
        issuer: base,
        authorization_endpoint: base + '/authorize',
        token_endpoint: base + '/token',
        userinfo_endpoint: base + '/userinfo',
        jwks_uri: base + '/jwks',
        id_token_signing_alg_values_supported: ['RS256'],
      }),
    )
    return
  }
  Promise.resolve(handle(req, res)).catch((e) => {
    console.error(e)
    res.writeHead(500).end()
  })
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
Object.assign(process.env, {
  BETTER_AUTH_URL: base,
  BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
  SUKI_ID_URL: base,
  SUKI_ID_CLIENT_ID: 'local',
  SUKI_ID_CLIENT_SECRET: 'local',
  ADMIN_EMAILS: 'local@example.org',
  DATABASE_URL: 'postgres://127.0.0.1:1/test',
  MY_PG_URL: 'https://example.invalid',
  MY_PG_SECRET_KEY: 'sk_test',
  TURSO_DATABASE_URL: 'libsql://example.invalid',
  TURSO_AUTH_TOKEN: 'test',
  KV_REST_API_URL: 'https://example.invalid',
  KV_REST_API_TOKEN: 'test',
})
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input)
  // 本地 SSR 不会挂载 Makers 边缘函数，模拟独立 KV 桥的首页读取。
  if (
    target === 'edgeone' &&
    url.origin === base &&
    url.pathname === '/api/edge-kv'
  ) {
    assert.equal(init.method, 'POST')
    assert.match(init.headers.Authorization, /^Bearer .+/)
    assert.deepEqual(JSON.parse(init.body), [{ op: 'get', key: 'c_site' }])
    return Response.json([null])
  }
  if (url.hostname === 'example.invalid') {
    const commands = JSON.parse(init?.body ?? '[]')
    const execute = (cmd) => ({
      result:
        cmd[1] === 'l_demo'
          ? JSON.stringify({
              id: 'id',
              v: 1,
              url: 'https://example.org/destination',
            })
          : null,
    })
    return Response.json(
      Array.isArray(commands[0]) ? commands.map(execute) : execute(commands),
    )
  }
  return originalFetch(input, init)
}
let handle
try {
  if (target === 'edgeone') {
    const { default: handler } =
      await import('../.edgeone/cloud-functions/ssr-node/handler.js')
    handle = async (req, res) => {
      const response = await handler(req)
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(await response.text())
    }
  } else if (target === 'vercel') {
    const { default: handler } =
      await import('../.vercel/output/functions/__server.func/index.mjs')
    handle = async (req, res) => {
      const response = await handler.fetch(
        new Request(base + req.url, {
          method: req.method,
          headers: req.headers,
        }),
        { waitUntil: () => {} },
      )
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(await response.text())
    }
  } else throw new Error('Expected vercel or edgeone')
  if (target === 'vercel') {
    for (const [slug, expected] of [
      ['DEMO', 'https://example.org/destination'],
      ['missing', '/not-found'],
    ]) {
      const result = await fetch(base + '/' + slug, {
        method: 'HEAD',
        redirect: 'manual',
      })
      console.log('HEAD', slug, result.status, result.headers.get('location'))
      assert.equal(result.status, 302)
      assert.equal(result.headers.get('location'), expected)
    }
  }
  for (const accept of ['text/html', 'application/json']) {
    const result = await fetch(base + '/confirm', {
      method: 'POST',
      headers: { accept },
    })
    assert.equal(result.status, 403)
    const body = await result.text()
    if (accept === 'text/html') assert.match(body, /无权访问此页面/)
    else assert.doesNotMatch(body, /<html/)
    console.log(target, 'POST /confirm', accept, result.status)
  }
  for (const path of [
    '/',
    '/login',
    '/dashboard',
    '/expired',
    '/not-found',
    '/password?slug=abc&q=a%3D1',
  ]) {
    const result = await fetch(base + path, { redirect: 'manual' })
    console.log(target, path, result.status, result.headers.get('location'))

    if (path === '/dashboard') {
      assert.ok([302, 307].includes(result.status))
      assert.equal(
        new URL(result.headers.get('location'), base).pathname,
        '/login',
      )
    } else {
      assert.equal(result.status, 200)
      assert.match(await result.text(), /SUKI Link/)
    }
  }
} finally {
  globalThis.fetch = originalFetch
  server.close()
  server.closeAllConnections()
}
