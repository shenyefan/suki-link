import { fallbackBody, fallbackStyle } from './fallback'
import { errorReason } from './reason'

export function ErrorDocument({ status }: { status: number }) {
  const reason = errorReason(status)
  return (
    <html lang="zh-CN">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{reason} · SUKI Link</title>
        <style>{fallbackStyle}</style>
      </head>
      <body dangerouslySetInnerHTML={{ __html: fallbackBody(status) }} />
    </html>
  )
}
