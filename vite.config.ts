import path from 'node:path'
import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'
import type { PluginOption } from 'vite'

// 每个部署目标使用平台官方推荐的 TanStack Start 集成，并选定对应的数据库实现。
const targets: Record<
  string,
  {
    plugin: () => PluginOption
    platform: 'node' | 'cloudflare' | 'vercel' | 'edgeone'
  }
> = {
  node: { plugin: () => nitro({ preset: 'node-server' }), platform: 'node' },
  vercel: { plugin: () => nitro({ preset: 'vercel' }), platform: 'vercel' },
  cloudflare: {
    plugin: () => cloudflare({ viteEnvironment: { name: 'ssr' } }),
    platform: 'cloudflare',
  },
  edgeone: {
    plugin: () => nitro({ preset: 'edgeone-pages' }),
    platform: 'edgeone',
  },
}

export default defineConfig(({ mode }) => {
  // 用 `vite --mode <目标>`（跨平台）选择部署目标；EdgeOne 官方 CLI 仍可用环境变量指定。
  const name = process.env.DEPLOY_TARGET ?? (mode in targets ? mode : 'node')
  const target = targets[name]
  if (!target)
    throw new Error(`部署目标必须是：${Object.keys(targets).join(', ')}`)

  return {
    resolve: {
      tsconfigPaths: true,
      alias: {
        '#title-fetch': path.resolve(
          target.platform === 'cloudflare'
            ? 'src/server/title-worker.ts'
            : 'src/server/title-node.ts',
        ),
        '#platform': path.resolve(`src/server/platform/${target.platform}.ts`),
      },
    },
    plugins: [
      devtools(),
      target.plugin(),
      tailwindcss(),
      tanstackStart(),
      viteReact(),
    ],
  }
})
