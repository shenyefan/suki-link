import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // 与各测试请求的 Origin 一致；OIDC Provider 初始化时需要确定的签发方地址。
    env: { BETTER_AUTH_URL: 'http://localhost:5173' },
  },
})
