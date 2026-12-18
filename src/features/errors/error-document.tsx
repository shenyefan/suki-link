import { errorReason } from './reason'

export function ErrorDocument({ status }: { status: number }) {
  const reason = errorReason(status)
  return (
    <html lang="zh-CN">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{reason} · SUKI Link</title>
        <style>{`
        :root{color-scheme:light dark;font:16px system-ui;text-align:center}
        body{margin:0;min-height:100dvh;display:grid;grid-template-rows:1fr auto;place-items:center}
        main{width:min(400px,88vw)}
        strong{font:200 clamp(120px,28vw,200px)/1 system-ui;letter-spacing:-.06em;background:linear-gradient(currentColor,transparent 130%);background-clip:text;-webkit-text-fill-color:transparent}
        h1{font-size:1rem;opacity:.7;margin:1rem 0 2.5rem}
        a{display:block;color:inherit;text-decoration:none;padding:.85rem;border:1px solid;border-radius:2rem}
        footer{padding:2rem;font-size:.75rem;opacity:.65}
      `}</style>
      </head>
      <body>
        <main>
          <strong>{status}</strong>
          <h1>{reason}</h1>
          <a href="/">返回首页</a>
        </main>
        <footer>© {new Date().getFullYear()} SUKI Link</footer>
      </body>
    </html>
  )
}
