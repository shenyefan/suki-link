// 根文档或服务端渲染失败时，避免依赖路由、脚本和应用样式。
export function errorReason(status: number) {
  switch (status) {
    case 400:
      return '请求无效'
    case 401:
      return '请先登录'
    case 403:
      return '无权访问此页面'
    case 404:
      return '页面不存在'
    case 429:
      return '请求过于频繁，请稍后再试'
    default:
      return status >= 500 ? '服务暂时不可用' : '请求无法完成'
  }
}
