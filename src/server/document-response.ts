import { fallbackBody, fallbackStyle } from '../features/errors/fallback'
import { errorReason } from '../features/errors/reason'

export function documentResponse(request: Request, response: Response) {
  const dest = request.headers.get('sec-fetch-dest')
  const document = dest
    ? ['document', 'iframe', 'frame'].includes(dest)
    : request.headers.get('accept')?.includes('text/html')
  if (
    !document ||
    !['GET', 'POST'].includes(request.method) ||
    response.status < 400 ||
    response.headers.get('content-type')?.toLowerCase().startsWith('text/html')
  )
    return response

  const headers = new Headers(response.headers)
  for (const name of [
    'content-length',
    'content-encoding',
    'content-disposition',
    'etag',
    'content-md5',
    'content-digest',
    'content-range',
  ])
    headers.delete(name)
  headers.set('content-type', 'text/html; charset=utf-8')
  headers.set('cache-control', 'no-store')
  const status = response.status
  // 也在 EdgeOne 中间件执行，只插入 HTTP 数字状态码和固定文案。
  const reason = errorReason(status)
  const html = `<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${reason} · SUKI Link</title>
  <style>${fallbackStyle}</style></head><body>${fallbackBody(status)}</body></html>`
  return new Response('<!doctype html>' + html, { status, headers })
}
