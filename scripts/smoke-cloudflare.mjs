import { betterAuth } from 'better-auth'
import { testUtils } from 'better-auth/plugins'
import { getPlatformProxy, unstable_dev } from 'wrangler'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const path = '.wrangler/p1-' + randomUUID()
const proxy = await getPlatformProxy({ persist: { path: path + '/v3' } })
let cookie
const secret = randomUUID() + randomUUID()
const target = 'https://example.org/p1'
try {
  for (const f of ['0001_initial', '0002_links'])
    for (const sql of readFileSync('migrations/' + f + '.sql', 'utf8').split(
      ';',
    ))
      if (sql.trim()) await proxy.env.DB.prepare(sql).run()
  const fixture = betterAuth({
    database: proxy.env.DB,
    baseURL: 'http://localhost:3000',
    secret,
    plugins: [testUtils()],
  })
  const { test } = await fixture.$context
  const admin = await test.saveUser(
    test.createUser({ email: 'test@example.org', emailVerified: true }),
  )
  cookie = (await test.login({ userId: admin.id })).headers.get('cookie')
  await proxy.env.DB.prepare(
    'insert into "link" ("id","slug","url","confirm","createdAt","updatedAt") values (?,?,?,?,?,?)',
  )
    .bind(
      'a',
      'check',
      target,
      1,
      new Date().toISOString(),
      new Date().toISOString(),
    )
    .run()
  for (const [slug, fields] of Object.entries({
    abc: { forwardQuery: true },
    check: { confirm: true },
    locked: { passwordRev: '12345678' },
    closed: { expiresAt: 1 },
  }))
    await proxy.env.LINKS.put(
      'l_' + slug,
      JSON.stringify({ id: 'a', v: 1, url: target, ...fields }),
    )
} finally {
  await proxy.dispose()
}
const worker = await unstable_dev('dist/server/index.js', {
  config: 'dist/server/wrangler.json',
  local: true,
  port: 0,
  persist: true,
  persistTo: path,
  ip: '127.0.0.1',
  experimental: { disableExperimentalWarning: true },
  vars: {
    BETTER_AUTH_URL: 'http://localhost:3000',
    BETTER_AUTH_SECRET: secret,
    SUKI_ID_URL: 'http://127.0.0.1:1',
    SUKI_ID_CLIENT_ID: 'local',
    SUKI_ID_CLIENT_SECRET: 'local',
    ADMIN_EMAILS: 'test@example.org',
  },
})
try {
  // 确保 Wrangler 也经过项目的 server.ts，而非框架默认入口。
  for (const accept of ['text/html', 'application/json']) {
    const response = await worker.fetch('/confirm', {
      method: 'POST',
      headers: { accept },
    })
    assert.equal(response.status, 403)
    const body = await response.text()
    if (accept === 'text/html') assert.match(body, /无权访问此页面/)
    else assert.doesNotMatch(body, /<html/)
  }
  for (const [path, expected] of [
    ['/', 200],
    ['/ABC?q=1', target + '?q=1'],
    ['/missing', '/not-found'],
    ['/closed', '/expired'],
    ['/locked', '/password?slug=locked&q='],
    ['/check', '/confirm?slug=check&q='],
    ['/confirm?slug=check&q=', 200],
  ]) {
    const response = await worker.fetch(path, { redirect: 'manual' })
    const body = await response.text()
    console.log(
      path,
      response.status,
      response.headers.get('location'),
      body.includes(target),
    )
    if (typeof expected === 'number') assert.equal(response.status, expected)
    else assert.equal(response.headers.get('location'), expected)
    if (path.startsWith('/confirm?')) {
      assert.ok(body.includes(target))
      assert.match(body, /<\/h1><p class="stage-target" dir="ltr">/)
    }
  }
  for (const slug of ['null', '123456789012345678901', '1e5']) {
    const page = await worker.fetch('/password?slug=' + slug + '&q=', {
      redirect: 'manual',
    })
    assert.equal(page.status, 200, page.headers.get('location') ?? slug)
    const html = await page.text()
    assert.match(html, /<\/h1><p class="stage-target" dir="ltr">/)
    assert.ok(html.includes('>' + slug + '<'))
  }
  const adminPage = await worker.fetch('/dashboard', {
    headers: { cookie },
    redirect: 'manual',
  })
  const adminHTML = await adminPage.text()
  console.log(
    'dashboard',
    adminPage.status,
    adminPage.headers.get('location'),
    adminHTML.includes('test@example.org'),
  )
  assert.equal(adminPage.status, 200)
  assert.ok(adminHTML.includes('test@example.org'))
  for (const origin of [
    'https://example.org',
    'null',
    'http://localhost:3000.example.org',
  ]) {
    const denied = await fetch(
      'http://127.0.0.1:' + worker.port + '/confirm?slug=check&q=',
      {
        method: 'POST',
        redirect: 'manual',
        headers: {
          origin,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: '',
      },
    )
    assert.equal(denied.status, 403)
  }
  const confirmed = await fetch(
    'http://127.0.0.1:' + worker.port + '/confirm?slug=check&q=',
    {
      method: 'POST',
      redirect: 'manual',
      headers: {
        origin: 'http://localhost:3000',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: '',
    },
  )
  console.log(
    'POST confirmation',
    confirmed.status,
    confirmed.headers.get('location'),
    (await confirmed.text()).slice(0, 120),
  )
  assert.equal(confirmed.status, 303)
  assert.equal(confirmed.headers.get('location'), target)
} finally {
  await worker.stop()
}
