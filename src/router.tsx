import {
  AppBoundary,
  RouteError,
  NotFound,
} from './features/errors/app-boundary'
import {
  defaultParseSearch,
  defaultStringifySearch,
  createRouter as createTanStackRouter,
} from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { routeTree } from './routeTree.gen'
import { getContext } from './integrations/tanstack-query/root-provider'

export function getRouter() {
  // 每次调用（每个服务端渲染请求）各建一个 QueryClient，避免不同用户的数据互相泄漏。
  const context = getContext()

  const router = createTanStackRouter({
    routeTree,
    parseSearch(search) {
      const parsed = defaultParseSearch(search)
      // 短码是原始文本，不能把 null、科学计数法或长数字转换成 JSON 值。
      const slug = new URLSearchParams(search).get('slug')
      if (slug && /^[a-z0-9]{1,64}$/i.test(slug)) return { ...parsed, slug }
      return parsed
    },
    stringifySearch(search) {
      const encoded = defaultStringifySearch(search)
      if (
        typeof search.slug !== 'string' ||
        !/^[a-z0-9]{1,64}$/i.test(search.slug)
      )
        return encoded
      const params = new URLSearchParams(encoded)
      params.set('slug', search.slug)
      return '?' + params.toString()
    },
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: NotFound,
    disableGlobalCatchBoundary: true,
    InnerWrap: AppBoundary,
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
