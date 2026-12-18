# TODO

## 当前阶段：P2 前端开发与 P1 联调（P0 线上验收待完成）

文档（CLAUDE.md、DATA.md、README.md）已建立，决策已由用户确认（2026-11-23）：只保留 SUKI ID 登录、访问统计按平台（EdgeOne 用 TEO、Cloudflare 用 GraphQL Analytics、Vercel / Node 用数据库计数）、不提供对外 REST API、slug 只含小写字母与数字、默认 302、不做 `old` 数据迁移。

## 2026-12-17 方案更新

- [x] 对齐 suki-auth 的四平台数据库，保留各平台 KV。确认 HeroUI 与自适应链接卡片规范，补齐项目技能。
- [ ] 验证 Node pg、Cloudflare D1、EdgeOne Makers PostgreSQL（含 RPC 权限）、Vercel Marketplace Turso 的迁移和读写。分别验证 KV 投影、删除和重建，以及 Node 无 KV 时的查询。

## P0 基础框架

- [x] 运行官方 CLI add-on：`better-auth`、`tanstack-query`；升级 Nitro、`@types/node` 与 suki-auth 对齐；补齐 `tsconfig` 严格选项与 `#platform` 别名
- [x] `vite.config.ts` 的 `targets` 表与四个构建脚本（写法同 suki-auth）
- [x] 平台层：`database`、`secret`、`ipAddressHeaders`、`kv`、`sukiId`、`adminEmails`；按 DATA.md §1 分平台接入驱动；Upstash 实现（`@upstash/redis`）；Cloudflare `wrangler.jsonc`（D1 `DB`、KV `LINKS`）
- [x] EdgeOne 边缘源码 `src/server/platform/edgeone-edge.ts` 与打包脚本 `scripts/build-edgeone-edge.mjs`：KV 桥接（批量操作、派生令牌鉴权）
- [ ] **EdgeOne 跳转入口实测**（CLAUDE.md §4.3）：中间件内能否访问 KV 全局变量；`edge-functions/[slug].js` 是否截获云函数路由与静态资源；选定方案后写回 CLAUDE.md
- [ ] **统计实测**：`tencentcloud-sdk-nodejs-teo` 在 EdgeOne 云函数中构建与调用；Vercel 上 `@vercel/functions` 的 `waitUntil` 在 TanStack Start 服务端路由中生效（响应先返回、写入随后完成）；结论写回 CLAUDE.md §6.4
- [x] 平台层 `analytics` 成员（CLAUDE.md §4.2）
- [x] Better Auth：`genericOAuth`（SUKI ID）、`ADMIN_EMAILS` 白名单（建号钩子 + `adminMiddleware`）、浏览器端 `authClient`、`/login` 与 `/dashboard` 守卫。
- [ ] 在 SUKI ID 后台登记本地与线上回调地址
- [x] Vitest、ESLint、Prettier；README 部署说明
- [ ] 完成标志：四个目标可构建；能经 SUKI ID 登录，白名单外邮箱被拒；各平台 KV 能读写一个键

### P0 本地验证范围

- TanStack CLI 在干净的临时副本生成 add-on，主工作区保留原项目配置并按 suki-auth 接入。Better Auth 1.7.26 使用 signIn.social，回调为 /api/auth/callback/suki-id。
- 本地模拟 OIDC 完成 S256、用户信息回调与会话读取。PGlite 验证 Makers RPC 权限、驱动和认证用户写入。Turso 使用模拟 HTTP 管道，Vercel 只验证 waitUntil 收到 Promise。
- Cloudflare 本地 D1 完成初始迁移，Workers KV 完成单键写读删。EdgeOne 桥接签名和批量操作使用内存替身。Vercel 和 EdgeOne 构建产物本地验证匿名路由。
- 线上仍需登记 OIDC 回调，验证平台数据库与 KV、Makers 边缘路由优先级、TEO 真实调用以及 Vercel 响应后的计数持久化。上线前再验证投影重建及无 KV 跳转。

## P1 后端

- [x] `src/features/links/link-input.ts`：slug 规则、随机生成、保留表；保留表覆盖全部顶层路由段的测试
- [x] 表结构：`link`、`setting`、`visitHour`、`visitDay`（Better Auth schema 插件 + 两份迁移）
- [x] `src/server/redirect.ts`：跳转解析（CLAUDE.md §5 每一步）、PBKDF2 密码摘要、访问 Cookie 签名与校验
- [x] 跳转服务端路由 `/$slug` 与 `/`；EdgeOne 跳转入口打包
- [x] 链接读写与 KV 同步，读取 / 创建 / 编辑 / 删除服务端函数，管理员中间件。
- [x] 列表搜索、排序和游标分页。
- [x] 访客服务端函数：密码校验（补齐 1 秒）、确认页目标
- [x] 设置读写与 `c_site` 同步；统计凭据（TEO、Cloudflare）加密存储；重建边缘数据（分页）
- [x] 导入（分块）与导出
- [x] 访问统计（CLAUDE.md §6.4）：`server/analytics/` 的 teo / cloudflare / database 三种来源返回同一结构；数据库计数写入（跳转成功后经 `defer`）；EdgeOne 附加数据
- [x] 测试：内存 KV + 本地 D1 与 PostgreSQL，验证数据库与 KV 的持久状态

- [ ] 端到端验证管理操作与真实平台统计。数据库趋势和 Top 排名已统一按 UTC 小时写入，需验证线上异步写入及平台统计口径。

## P2 前端

- [x] 接入 HeroUI 访客页、后台导航、自动换列的链接卡片、编辑与备份、统计概览和设置。
- [x] 统一全局搜索、排序、设置页备份及边缘配置检测，改用 HeroUI 日期选择器和自适应弹窗。
- [ ] 补齐地理分布图、环比数据，并用真实 EdgeOne 数据验证附加统计面板。

- [ ] 全站直接使用 HeroUI v3，按 DESIGN.md 完成浅深色主题和浮层、焦点、禁用状态。
- [ ] 链接管理用独立 Card，随容器宽度自动换列。连续缩放、切换侧栏、分屏、长 URL、键盘操作及滚动加载都要验收。
- [ ] 用项目技能 `dataviz` 复核统计图表的可访问性，保留 DESIGN.md 配色。
- [ ] 访客页、登录、后台（链接、导入导出、统计、设置），范围见 CLAUDE.md §9
- [ ] 390 / 820 / 1280 / 1600px × 浅 / 深色验收

## 已决定不做

- `old` 分支的数据迁移与导出格式兼容（2026-11-23 用户决定）
- SUKI ID 以外的登录方式（密码、注册、`/setup`）（2026-11-23 用户决定）
- 对外 REST API / API Key（2026-11-23 用户决定）
- 区分大小写、含连字符或其他字符的 slug（2026-11-23 用户决定）
- KV 索引、KV 计数、在 KV 中存认证数据（CLAUDE.md §16）
- Vercel Edge Config 作为 KV（写入经管理 API、容量小）
