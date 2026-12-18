# SUKI Link

边缘短链系统（重建分支，实现中）。基于 TanStack Start，同一套代码可部署到 Node 服务器、Cloudflare、EdgeOne Pages 或 Vercel：链接与设置存数据库，配置 KV 时跳转只读 KV。协作规范见 [CLAUDE.md](CLAUDE.md)，设计规范见 [DESIGN.md](DESIGN.md)，数据契约见 [DATA.md](DATA.md)，进度见 [TODO.md](TODO.md)。

## 目标功能

全站统一使用 HeroUI v3，沿用 DESIGN.md 的浅色与深色配色。链接管理按内容区宽度自适应排列独立卡片，点卡片查看该链接统计。

- 短链创建、编辑、删除、搜索；自定义或随机 slug（小写字母与数字）
- 访问密码、跳转前确认、遮蔽跳转、查询参数透传、过期时间
- JSON 导入导出（备份）
- 访问统计（可按短链筛选）：EdgeOne 用 TEO、Cloudflare 用 GraphQL Analytics，Vercel / Node 由数据库计数
- 后台只能经 SUKI ID（OIDC）登录
- 跳转在边缘读取 KV；数据库为唯一事实来源，可随时重建边缘数据

## 部署目标

| 目标          | 构建命令                | 数据库            | KV                                       |
| ------------- | ----------------------- | ----------------- | ---------------------------------------- |
| Node 服务器   | `pnpm build:node`       | PostgreSQL（pg）  | 可选 Upstash Redis；不配置时跳转读数据库 |
| Cloudflare    | `pnpm build:cloudflare` | D1（绑定 `DB`）   | Workers KV（绑定 `LINKS`）               |
| EdgeOne Pages | `pnpm build:edgeone`    | Makers PostgreSQL | EdgeOne KV（变量名 `links_kv`）          |
| Vercel        | `pnpm build:vercel`     | Marketplace Turso | Upstash Redis（Vercel Marketplace）      |

## 环境变量

| 变量                                         | 说明                                                                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `BETTER_AUTH_URL`                            | 对外访问的站点源，如 `https://s.example.com`，必须与浏览器提交跳转确认时的协议、域名和端口一致                           |
| `BETTER_AUTH_SECRET`                         | 至少 32 个字符，`openssl rand -base64 32` 生成                                                                           |
| `DATABASE_URL`                               | Node 专用 PostgreSQL 连接串                                                                                              |
| `MY_PG_URL`、`MY_PG_SECRET_KEY`              | EdgeOne 绑定 Makers PostgreSQL，别名 `MY_PG`，仅云函数读取                                                               |
| `TURSO_DATABASE_URL`、`TURSO_AUTH_TOKEN`     | Vercel Marketplace 连接 Turso 后注入，仅服务端读取                                                                       |
| `KV_REST_API_URL`、`KV_REST_API_TOKEN`       | Upstash Redis（Vercel 必需，Node 可选）                                                                                  |
| `SUKI_ID_URL`                                | SUKI ID 站点地址，如 `https://id.example.com`                                                                            |
| `SUKI_ID_CLIENT_ID`、`SUKI_ID_CLIENT_SECRET` | 在 SUKI ID 后台添加使用 client_secret_basic 的 OIDC 客户端取得；回调地址填 `<BETTER_AUTH_URL>/api/auth/callback/suki-id` |
| `ADMIN_EMAILS`                               | 允许登录后台的 SUKI ID 邮箱，逗号分隔                                                                                    |

迁移与 EdgeOne RPC 见 [DATA.md](DATA.md)。Vercel 分别连接 Turso 和 Upstash。仅 Node 允许省略 KV，此时跳转查询 PostgreSQL。

## 本地开发

P0 已接入平台层、SUKI ID 登录和后台守卫。公开跳转、密码与确认页、链接管理、备份、统计和设置已接入。链接卡片按容器可用宽度自动换列。真实 SUKI ID 登录和各平台线上读写仍待验收。

运行 `pnpm build:cloudflare` 后执行 `pnpm smoke:cloudflare`，可在隔离的本地 D1 和 KV 上验证跳转、后台守卫和测试管理员读取链接。Vercel 和 EdgeOne 构建后分别执行 `node scripts/smoke-platform.mjs vercel` 和 `node scripts/smoke-platform.mjs edgeone`。本地模拟不覆盖线上中间件优先级和真实凭据。

使用 Node.js ≥ 24 和 pnpm。执行 `pnpm install` 后，将 `.dev.vars.example` 的变量填入本地 `.env.local`，另加 Node 专用 `DATABASE_URL`。本地站点使用 `http://localhost:3000`，SUKI ID 应使用独立端口或域名。若 SUKI ID 的 Web 客户端要求 HTTPS，请使用独立的 HTTPS 调试域名，并同步更新 `BETTER_AUTH_URL` 与已登记的回调地址。两个 URL 环境变量均填写站点源，不带路径。

```bash
# 对空 PostgreSQL 库执行一次，连接串需已导入当前终端
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/postgres/0001_initial.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/postgres/0002_links.sql
pnpm dev
```

已有 P0 数据库仅需追加同方言的 `0002_links.sql`，无需重建认证表。Cloudflare 由 Wrangler 按迁移记录执行。

## 各平台接入

- Node 配置进程环境后执行 `pnpm build:node`、`pnpm start`。Upstash 两项变量一起提供或一起省略。
- Cloudflare 将本地变量填入 `.dev.vars`，执行 `pnpm db:migrate:cloudflare --local` 和 `pnpm dev:cloudflare`。部署前给 wrangler.jsonc 中的 DB 和 LINKS 配置实际 database_id 和 id，设置远端变量与密钥，确认目标库后运行 `pnpm db:migrate:cloudflare --remote`、`pnpm build:cloudflare` 和 `pnpm exec wrangler deploy`。
- EdgeOne 绑定 Makers PostgreSQL（MY_PG），在空库依次运行 `migrations/postgres/0001_initial.sql`、`migrations/postgres/0002_links.sql` 和 `migrations/edgeone/suki_query.sql`。确认 service_role 可访问业务表。绑定独立 KV 全局变量 links_kv。云函数和边缘函数使用相同的 BETTER_AUTH_SECRET，Makers 密钥只交给云函数。`pnpm build:edgeone` 生成 .edgeone，仓库内的 edge-functions/api/edge-kv.js 与 middleware.js 由平台打包。部署后先确认未授权 POST /api/edge-kv 返回 403，再验证云函数批量读写。
- Vercel 连接 Marketplace Turso 和 Upstash Redis，核对两组注入变量与上表一致。对空 Turso 库依次执行 `migrations/0001_initial.sql` 与 `migrations/0002_links.sql`，使用 `pnpm build:vercel`。每个环境使用独立的库与 KV。

## 本地检查

执行 `pnpm typecheck`、`pnpm test`、`pnpm lint` 和 `pnpm check`。构建 Vercel、EdgeOne 后分别运行 `node scripts/smoke-platform.mjs vercel` 和 `node scripts/smoke-platform.mjs edgeone` 检查匿名路由。模拟 OIDC、PGlite、Turso 请求和内存 KV 测试不连接线上资源。

统计提供方凭据由后台加密存储，详见 DATA.md。
