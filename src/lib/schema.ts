import type { BetterAuthPlugin } from 'better-auth'

const text = { type: 'string', required: true } as const
const optionalText = { type: 'string', required: false } as const
const flag = { type: 'boolean', required: true, defaultValue: false } as const
const timestamp = {
  type: 'date',
  required: true,
  defaultValue: () => new Date(),
} as const
const visit = {
  linkId: {
    ...text,
    references: { model: 'link', field: 'id', onDelete: 'cascade' },
  },
  count: { type: 'number', required: true },
} as const

// 复合唯一约束与跨列索引见 0002_links.sql。
export const schemaPlugin = () =>
  ({
    id: 'suki-link',
    schema: {
      link: {
        fields: {
          slug: { ...text, unique: true },
          url: text,
          comment: optionalText,
          passwordHash: optionalText,
          forwardQuery: flag,
          cloaking: flag,
          confirm: flag,
          expiresAt: { type: 'date', required: false },
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      },
      setting: {
        fields: {
          key: { ...text, unique: true },
          value: text,
          updatedAt: timestamp,
        },
      },
      visitHour: { fields: { ...visit, hour: text } },
      visitDay: {
        fields: { ...visit, day: text, dimension: text, value: text },
      },
    },
  }) satisfies BetterAuthPlugin
