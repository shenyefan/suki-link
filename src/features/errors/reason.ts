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
    case 410:
      return '链接已过期'
    case 429:
      return '请求过于频繁'
    default:
      return status >= 500 ? '服务暂时不可用' : '请求无法完成'
  }
}

export function errorDetail(status: number) {
  switch (status) {
    case 400:
      return '请检查链接是否完整，再试一次。'
    case 401:
      return '请登录后再访问此页面。'
    case 403:
      return '请重新打开原始链接，或联系管理员确认权限。'
    case 404:
      return '请检查地址是否正确，或联系分享者获取新链接。'
    case 410:
      return '请联系分享者获取新的访问链接。'
    case 429:
      return '请稍后再试。'
    default:
      return status >= 500
        ? '服务暂时遇到问题，请稍后再试。'
        : '请重新打开原始链接后再试。'
  }
}
