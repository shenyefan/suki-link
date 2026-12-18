import { createServerFn } from '@tanstack/react-start'
import { getRequest, setResponseHeader } from '@tanstack/react-start/server'
import { z } from 'zod'
import { slugInput } from '../links/link-input'
import { unlock, confirmation } from '#/server/visitor'

export const verifyLink = createServerFn({ method: 'POST' })
  .validator(z.object({ slug: slugInput, password: z.string() }))
  .handler(async ({ data }) => {
    const cookie = await unlock(data.slug, data.password)
    if (cookie) setResponseHeader('Set-Cookie', cookie)
    return !!cookie
  })
export const getTarget = createServerFn({ method: 'GET' })
  .validator(z.object({ slug: slugInput, q: z.string() }))
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'no-store')
    const url = await confirmation(getRequest(), data.slug, data.q, false)
    return typeof url === 'string' ? url : null
  })
