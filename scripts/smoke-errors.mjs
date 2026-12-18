// 先构建对应目标，再运行 node scripts/smoke-errors.mjs <目标> [dev]。
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
const [, , target, mode] = process.argv
assert.ok(['node', 'vercel', 'edgeone', 'cloudflare'].includes(target))
process.env.DEPLOY_TARGET = target
process.env.BETTER_AUTH_SECRET = ''
process.env.DATABASE_URL = ''
process.env.MY_PG_URL = ''
process.env.TURSO_DATABASE_URL = ''
const host = '127.0.0.1'
async function check(base) {
  for (const page of [true, false]) {
    const res = await fetch(base + '/', {
      headers: {
        accept: page ? 'text/html' : 'application/json',
        'sec-fetch-dest': page ? 'document' : 'empty',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(180000),
    })
    const text = await res.text()
    console.log(
      target,
      mode ?? 'build',
      page ? 'page' : 'api',
      res.status,
      res.headers.get('content-type'),
    )
    assert.equal(res.status, 500)
    if (page) {
      assert.match(res.headers.get('content-type') ?? '', /^text\/html/)
      assert.match(text, /服务暂时不可用/)
      assert.doesNotMatch(
        text,
        /HTTPError|ZodError|BETTER_AUTH_SECRET|DATABASE_URL/,
      )
      assert.match(res.headers.get('cache-control') ?? '', /no-store/)
    } else {
      assert.match(res.headers.get('content-type') ?? '', /^application\/json/)
      JSON.parse(text)
    }
  }
}
if (mode === 'dev') {
  const { createServer: vite } = await import('vite')
  const server = await vite({
    optimizeDeps: { noDiscovery: true, include: [] },
    mode: target === 'node' ? 'development' : target,
    server: { host, port: 0, open: false },
  })
  try {
    await server.listen()
    await check('http://' + host + ':' + server.httpServer.address().port)
  } finally {
    await server.close()
  }
} else if (target === 'cloudflare') {
  const { unstable_dev } = await import('wrangler')
  const worker = await unstable_dev('dist/server/index.js', {
    config: 'dist/server/wrangler.json',
    local: true,
    ip: host,
    port: 0,
    vars: { BETTER_AUTH_SECRET: '' },
    experimental: { disableExperimentalWarning: true },
  })
  try {
    await check('http://' + host + ':' + worker.port)
  } finally {
    await worker.stop()
  }
} else {
  const server = createServer()
  server.listen(0, host)
  await once(server, 'listening')
  const port = server.address().port
  const base = 'http://' + host + ':' + port
  if (target === 'node') {
    await new Promise((resolve) => server.close(resolve))
    const child = spawn(process.execPath, ['.output/server/index.mjs'], {
      env: { ...process.env, NITRO_HOST: host, NITRO_PORT: String(port) },
      stdio: 'inherit',
    })
    try {
      for (let i = 0; i < 100; i++) {
        try {
          await fetch(base + '/login', { method: 'HEAD' })
          break
        } catch {
          await delay(100)
        }
      }
      await check(base)
    } finally {
      child.kill()
    }
  } else {
    try {
      const handle =
        target === 'edgeone'
          ? (await import('../.edgeone/cloud-functions/ssr-node/handler.js'))
              .default
          : (
              await import('../.vercel/output/functions/__server.func/index.mjs')
            ).default
      server.on('request', async (req, res) => {
        const r =
          target === 'edgeone'
            ? await handle(req)
            : await handle.fetch(
                new Request(base + req.url, { headers: req.headers }),
                { waitUntil: () => {} },
              )
        res.writeHead(r.status, Object.fromEntries(r.headers))
        res.end(await r.text())
      })
      await check(base)
    } finally {
      server.close()
      server.closeAllConnections()
    }
  }
}
