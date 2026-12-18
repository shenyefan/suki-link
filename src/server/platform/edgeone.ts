import { config } from './config'
import { bridgeKV } from './bridge'
import { teo } from 'tencentcloud-sdk-nodejs-teo'
import '@tanstack/react-start/server-only'
import { createClient } from '@edgeone/makers-pg'
import { z } from 'zod'
import { makersDialect } from './makers-dialect'
import type { Platform } from './types'

const env = z
  .object({
    MY_PG_URL: z.url({ protocol: /^https$/ }).refine((value) => {
      const url = URL.parse(value)
      return !!url && !url.username && !url.password && !url.search && !url.hash
    }),
    MY_PG_SECRET_KEY: z.string().startsWith('sk_').min(4),
  })
  .parse(process.env)

const settings = config(process.env)
export const platform: Platform = {
  database: {
    dialect: makersDialect(createClient(env.MY_PG_URL, env.MY_PG_SECRET_KEY)),
    type: 'postgres',
    // Data API 每次调用使用独立事务，不能跨请求保留连接。
    transaction: false,
  },
  // EO 边缘节点覆盖写入该请求头，X-Forwarded-For 可能包含客户端提供的值。
  ipAddressHeaders: ['eo-connecting-ip'],
  ...settings,
  kv: bridgeKV(settings.baseURL, settings.secret),
  analytics: {
    kind: 'teo',
    client: (secretId, secretKey, region) =>
      new teo.v20220901.Client({
        credential: { secretId, secretKey },
        region,
      }),
  },
}
