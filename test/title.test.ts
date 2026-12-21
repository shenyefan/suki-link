import { it, expect, vi } from 'vitest'
import { titleFetch } from '#title-fetch'
import { resolveRequest } from '../src/server/redirect'
import { cloakingTitle, pageTitle } from '../src/server/page-title'

vi.mock('#title-fetch', () => ({ titleFetch: vi.fn() }))
it('extracts a bounded HTML title without following private redirects', async () => {
  const fetch = vi.mocked(titleFetch)
  fetch.mockResolvedValueOnce(
    new Response('<title> A &amp; B </title>', {
      headers: { 'content-type': 'text/html' },
    }),
  )
  expect(await pageTitle('https://example.org')).toBe('A & B')
  fetch.mockResolvedValueOnce(Response.redirect('http://127.0.0.1/'))
  expect(await pageTitle('https://example.org')).toBeNull()
  expect(await pageTitle('http://localhost')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('遮蔽页复用目标标题，转义 HTML，且不向抓取请求透传访客参数', async () => {
  const fetch = vi.mocked(titleFetch)
  fetch.mockClear()
  fetch.mockResolvedValueOnce(
    new Response('<title>中文 &amp; &lt;/title&gt;&lt;script&gt;</title>', {
      headers: { 'content-type': 'text/html' },
    }),
  )
  const url = 'https://example.org/page'
  const run = (method: string) =>
    resolveRequest(
      new Request('https://s.example.org/abc?x=1', { method }),
      async (key) =>
        key === 'c_site'
          ? null
          : JSON.stringify({
              v: 1,
              id: '1',
              url,
              cloaking: true,
              forwardQuery: true,
            }),
      'secret',
      undefined,
      cloakingTitle,
    )
  expect((await run('HEAD'))?.body).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
  const html = await (await run('GET'))?.text()
  expect(html).toContain(
    '<title>中文 &amp; &lt;/title&gt;&lt;script&gt;</title>',
  )
  expect(html).toContain('src="https://example.org/page?x=1"')
  expect(await (await run('GET'))?.text()).toBe(html)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0]?.[0].href).toBe(url)
})

it('抓取失败时遮蔽页显示 SUKI Link', async () => {
  vi.mocked(titleFetch).mockRejectedValueOnce(new Error('offline'))
  const response = await resolveRequest(
    new Request('https://s.example.org/abc'),
    async (key) =>
      key === 'c_site'
        ? null
        : JSON.stringify({
            v: 1,
            id: '1',
            url: 'https://example.net/page',
            cloaking: true,
          }),
    'secret',
    undefined,
    cloakingTitle,
  )
  expect(await response?.text()).toContain('<title>SUKI Link</title>')
})
