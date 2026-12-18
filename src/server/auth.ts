import '@tanstack/react-start/server-only'
import { createAuth } from '#/lib/auth'

let instance: Promise<ReturnType<typeof createAuth>> | undefined
export function getAuth() {
  return (instance ??= import('#platform').then(({ platform }) =>
    createAuth(platform),
  ))
}
export async function currentAdmin(headers: Headers) {
  // 匿名请求没有会话凭据，不必初始化数据库连接。
  if (!headers.get('cookie')) return null
  const { platform } = await import('#platform')
  const session = await (await getAuth()).api.getSession({ headers })
  if (
    !session ||
    !platform.adminEmails.has(session.user.email.trim().toLowerCase())
  )
    return null
  const { email, name, image } = session.user
  const avatar = image?.trim()
    ? URL.parse(image.trim(), platform.sukiId.url)
    : null
  return {
    email,
    name: name.trim(),
    image:
      avatar && ['https:', 'http:'].includes(avatar.protocol)
        ? avatar.href
        : null,
  }
}
