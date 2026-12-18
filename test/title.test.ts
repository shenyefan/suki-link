import { it, expect, vi } from 'vitest'
import { titleFetch } from '#title-fetch'
import { pageTitle } from '../src/server/page-title'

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
