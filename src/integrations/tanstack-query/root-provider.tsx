import { QueryClient } from '@tanstack/react-query'

export function getContext() {
  // 刚由 loader 或服务端渲染取回的数据短时间内不再重复请求。
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 5_000 } },
  })

  return {
    queryClient,
  }
}
export default function TanstackQueryProvider() {}
