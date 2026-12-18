import '@tanstack/react-start/server-only'

export type Range = '24h' | '7d' | '30d'
export type Point = { key: string; count: number }
export const dimensions = [
  'country',
  'referrer',
  'device',
  'browser',
  'os',
] as const
export type Tops = Record<string, Point[]>
export function windowFor(range: Range, now = new Date()) {
  const hourly = range === '24h'
  const size = hourly ? 24 : range === '7d' ? 7 : 30
  const step = hourly ? 3600000 : 86400000
  const start = new Date(
    Math.floor(now.getTime() / step) * step - (size - 1) * step,
  )
  const keys = Array.from({ length: size }, (_, i) =>
    new Date(start.getTime() + i * step)
      .toISOString()
      .slice(0, hourly ? 13 : 10),
  )
  return { start, end: now, hourly, keys }
}
export type Window = ReturnType<typeof windowFor>
export function report(time: Window, points: Point[], top: Tops) {
  const totals = new Map<string, number>()
  for (const p of points) {
    const key = p.key.slice(0, time.hourly ? 13 : 10)
    totals.set(key, (totals.get(key) ?? 0) + p.count)
  }
  const series = time.keys.map((key) => ({ key, count: totals.get(key) ?? 0 }))
  const extra: Record<string, Record<string, number>> = {}
  return { extra, total: series.reduce((n, p) => n + p.count, 0), series, top }
}
