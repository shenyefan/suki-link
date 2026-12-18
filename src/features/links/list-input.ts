import { z } from 'zod'

export const listInput = z.object({
  search: z.string().trim().max(2048).default(''),
  sort: z.enum(['newest', 'oldest', 'slug']).default('newest'),
  cursor: z
    .object({
      id: z.string(),
      slug: z.string(),
      createdAt: z.union([z.string(), z.number()]),
    })
    .optional(),
})
