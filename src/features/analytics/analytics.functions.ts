import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { slugInput } from '../links/link-input'
import { adminMiddleware } from '#/lib/session'
import { analytics } from '#/server/analytics/report'

export const getAnalytics = createServerFn({ method: 'GET' })
  .middleware([adminMiddleware])
  .validator(
    z.object({
      range: z.enum(['24h', '7d', '30d']),
      slug: slugInput.optional(),
    }),
  )
  .handler(({ data }) => analytics(data.range, data.slug))
