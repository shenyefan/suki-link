export const RESERVED_SLUGS = new Set([
  'api',
  'assets',
  'dashboard',
  'login',
  'password',
  'confirm',
  'expired',
  'favicon',
  'robots',
  'sitemap',
])
export function normalizeSlug(input: string, extra: readonly string[] = []) {
  if (!/^[a-zA-Z0-9]{1,64}$/.test(input)) return null
  const slug = input.toLowerCase()
  return RESERVED_SLUGS.has(slug) ||
    extra.some((word) => word.toLowerCase() === slug)
    ? null
    : slug
}
