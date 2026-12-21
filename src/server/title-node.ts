import { lookup } from 'node:dns/promises'
import { get as http } from 'node:http'
import { get as https } from 'node:https'
import { Readable } from 'node:stream'
import ipaddr from 'ipaddr.js'

export async function titleFetch(url: URL, signal: AbortSignal) {
  // 校验后固定连接 IP，保留原 Host 和 HTTPS 证书检查。
  const { address } = await lookup(url.hostname, { family: 4 })
  if (ipaddr.parse(address).range() !== 'unicast')
    throw new Error('Non-public address')
  return new Promise<Response>((resolve, reject) => {
    const get = url.protocol === 'https:' ? https : http
    get(
      url,
      {
        agent: false,
        signal,
        family: 4,
        lookup: (_host, _opts, cb) => cb(null, address, 4),
        headers: {
          accept: 'text/html',
          'x-suki-title-fetch': '1',
          'accept-encoding': 'identity',
        },
      },
      (res) => {
        const headers = new Headers()
        if (res.headers.location) headers.set('location', res.headers.location)
        headers.set('content-type', res.headers['content-type'] ?? '')
        if (res.statusCode !== 200) {
          res.destroy()
          resolve(new Response(null, { status: 302, headers }))
          return
        }
        resolve(
          new Response(Readable.toWeb(res) as ReadableStream<Uint8Array>, {
            headers,
          }),
        )
      },
    ).on('error', reject)
  })
}
