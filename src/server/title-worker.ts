export function titleFetch(url: URL, signal: AbortSignal) {
  return fetch(url, {
    redirect: 'manual',
    signal,
    headers: { accept: 'text/html', 'x-suki-title-fetch': '1' },
  })
}
