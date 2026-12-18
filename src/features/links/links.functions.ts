import { pageTitle } from '#/server/page-title'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { adminMiddleware } from '#/lib/session'
import { getLinks } from '#/server/links'
import { queryLinks } from '#/server/database'
import { listInput } from './list-input'
import { linkInput } from './link-input'

export const readLink = createServerFn({ method: 'GET' })
  .middleware([adminMiddleware])
  .validator(z.string().min(1))
  .handler(async ({ data }) => (await getLinks()).read(data))
export const createLink = createServerFn({ method: 'POST' })
  .middleware([adminMiddleware])
  .validator(linkInput)
  .handler(async ({ data }) =>
    (await getLinks()).save({
      ...data,
      comment: data.comment?.trim() || (await pageTitle(data.url)),
    }),
  )
export const editLink = createServerFn({ method: 'POST' })
  .middleware([adminMiddleware])
  .validator(z.object({ id: z.string().min(1), link: linkInput }))
  .handler(async ({ data }) => (await getLinks()).save(data.link, data.id))
export const deleteLink = createServerFn({ method: 'POST' })
  .middleware([adminMiddleware])
  .validator(z.string().min(1))
  .handler(async ({ data }) => (await getLinks()).remove(data))
export const listLinks = createServerFn({ method: 'GET' })
  .middleware([adminMiddleware])
  .validator(listInput)
  .handler(async ({ data }) => queryLinks(data))
