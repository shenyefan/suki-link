import { middleware } from '../src/server/platform/edgeone-middleware'
import { expect, test } from 'vitest'
import { documentResponse } from '../src/server/document-response'

test('navigation hides JSON details and preserves status and retry instructions', async () => {
  const request = new Request('https://example.org/', {
    headers: { accept: 'text/html' },
  })
  const response = documentResponse(
    request,
    Response.json(
      { error: 'internal details' },
      { status: 429, headers: { 'retry-after': '30' } },
    ),
  )
  expect(response.status).toBe(429)
  expect(response.headers.get('retry-after')).toBe('30')
  expect(response.headers.get('content-type')).toContain('text/html')
  const body = await response.text()
  expect(body).toContain('请求过于频繁')
  expect(body).toContain('返回首页')
  expect(body).not.toContain('internal details')
})

test('fetch requests and existing pages pass through', () => {
  const url = 'https://example.org/'
  const json = Response.json({}, { status: 500 })
  for (const headers of [
    new Headers(),
    new Headers({ 'sec-fetch-dest': 'empty', accept: 'text/html' }),
  ]) {
    expect(documentResponse(new Request(url, { headers }), json)).toBe(json)
  }
  const request = new Request(url, {
    headers: { 'sec-fetch-dest': 'document' },
  })
  for (const response of [
    Response.redirect(url),
    Response.json({}),
    new Response('page', {
      status: 404,
      headers: { 'content-type': 'text/html' },
    }),
  ]) {
    expect(documentResponse(request, response)).toBe(response)
  }
})
test('EdgeOne 中间件和云端均无法访问 KV 时浏览器收到 503 页面，HEAD 不带正文', async () => {
  for (const method of ['GET', 'HEAD']) {
    const response = await middleware({
      request: new Request('https://example.org/abc', {
        method,
        headers: { 'sec-fetch-dest': 'document' },
      }),
      next: async () =>
        new Response(null, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        }),
    })
    expect(response.status).toBe(503)
    expect(response.headers.get('cache-control')).toBe('no-store')
    if (method === 'HEAD') expect(response.body).toBeNull()
    else expect(await response.text()).toContain('服务暂时不可用')
  }
})

test.each([400, 401, 403, 404, 410, 429, 500, 502, 503])(
  'status %i uses the public layout without exposing internals',
  async (status) => {
    const res = documentResponse(
      new Request('https://example.org/', { headers: { accept: 'text/html' } }),
      new Response('sensitive trace', { status }),
    )
    expect(res.status).toBe(status)
    const body = await res.text()
    expect(body).toContain('class="public-stage"')
    expect(body).toContain('class="stage-action"')
    expect(body).toContain('>' + status + '</span>')
    expect(body).not.toContain('sensitive trace')
  },
)
