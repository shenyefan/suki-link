import { errorDetail, errorReason } from './reason'

// SSR 失败和边缘中间件无法依赖应用样式包。
const standaloneStyle = `
:root{font:16px system-ui,sans-serif;color-scheme:light dark;background:#fafafa;color:#171717;--body:#4d4d4d;--accent:#171717;--accent-foreground:#fff}
@media(prefers-color-scheme:dark){:root{background:#000;color:#ededed;--body:#a1a1a1;--accent:#ededed;--accent-foreground:#0a0a0a}}
*{box-sizing:border-box}body{margin:0}

`
export const stageStyle = `
.public-stage{min-height:100vh;min-height:100dvh;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:1fr auto;place-items:center;padding:clamp(16px,4vw,32px);background:
      radial-gradient(ellipse 55% 50% at 20% -10%, #50e3c22e, transparent),
      radial-gradient(ellipse 50% 50% at 62% -18%, #7928ca2b, transparent),
      radial-gradient(ellipse 45% 45% at 94% -14%, #ff00801c, transparent);}
.stage-inner{display:flex;flex-direction:column;align-items:center;gap:18px;text-align:center;width:min(100%,420px);min-width:0;padding-block:32px}
.stage-inner img{display:block;width:52px;height:52px}
.stage-inner .eyebrow{font:500 13px/1.4 ui-monospace,monospace;letter-spacing:.12em;color:var(--body)}
.stage-inner h1{font-size:clamp(26px,5vw,38px);font-weight:600;letter-spacing:-.04em;line-height:1.25;overflow-wrap:anywhere;margin:0;text-wrap:balance}
.stage-inner p{font-size:15px;line-height:1.7;margin:0;color:var(--body);text-wrap:pretty}
.stage-inner .button,.stage-inner .stage-action{display:inline-flex;align-items:center;justify-content:center;min-height:46px;border-radius:999px;padding-inline:30px;background:var(--accent);color:var(--accent-foreground);text-decoration:none;font-size:15px;font-weight:500}
.stage-inner .stage-action{margin-top:6px}
.public-stage footer{width:min(1200px,100%);display:flex;align-items:center;justify-content:space-between;min-height:44px}
.public-stage footer a{color:inherit;font-size:14px;font-weight:600;text-decoration:none}

`
export const fallbackStyle = standaloneStyle + stageStyle
export function fallbackBody(status: number) {
  return `<main class="public-stage"><div class="stage-inner"><img src="/favicon.svg" width="52" height="52" alt=""><span class="eyebrow">${status}</span><h1>${errorReason(status)}</h1><p>${errorDetail(status)}</p><a class="stage-action" href="/">返回首页</a></div><footer><a href="/">SUKI Link</a></footer></main>`
}
