import { createRouter as createTanStackRouter } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { routeTree } from './routeTree.gen'
import { getContext } from './integrations/tanstack-query/root-provider'

export function getRouter() {
  // 每次调用（每个服务端渲染请求）各建一个 QueryClient，避免不同用户的数据互相泄漏。
  const context = getContext()

  const router = createTanStackRouter({
    routeTree,
    context,
    scrollRestoration: true,
    // 指针停留在链接上时预加载目标路由。
    defaultPreload: 'intent',
    // 数据新鲜度交给 TanStack Query。
    defaultPreloadStaleTime: 0,
    // 加载超过 200ms 才显示骨架，一旦显示至少保留 400ms，避免一闪而过。
    defaultPendingMs: 200,
    defaultPendingMinMs: 400,
  })

  setupRouterSsrQueryIntegration({ router, queryClient: context.queryClient })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
