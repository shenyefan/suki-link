import '@tanstack/react-start/server-only'
import { schemaPlugin } from './schema'
import { betterAuth } from 'better-auth'
import { genericOAuth } from 'better-auth/plugins/generic-oauth'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import type { Platform } from '#/server/platform/types'

export function createAuth(platform: Platform) {
  const { sukiId, baseURL, secret, database, ipAddressHeaders, adminEmails } =
    platform
  return betterAuth({
    appName: 'SUKI Link',
    baseURL,
    secret,
    database,
    advanced: { ipAddress: { ipAddressHeaders } },
    emailAndPassword: { enabled: false },
    rateLimit: { enabled: true, storage: 'database' },
    databaseHooks: {
      user: {
        create: {
          before: async (user) =>
            adminEmails.has(user.email.trim().toLowerCase())
              ? { data: user }
              : false,
        },
      },
    },
    plugins: [
      schemaPlugin(),
      genericOAuth({
        config: [
          {
            providerId: 'suki-id',
            clientId: sukiId.clientId,
            clientSecret: sukiId.clientSecret,
            tokenEndpointAuth: { method: 'client_secret_basic' },
            discoveryUrl:
              sukiId.url + '/api/auth/.well-known/openid-configuration',
            overrideUserInfo: true,
            scopes: ['openid', 'profile', 'email'],
            pkce: true,
            requireIdTokenVerification: true,
          },
        ],
      }),
      tanstackStartCookies(),
    ],
  })
}
