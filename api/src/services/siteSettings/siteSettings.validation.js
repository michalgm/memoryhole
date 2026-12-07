import { keyBy } from 'lodash-es'
import { z } from 'zod'

import { ROLE_LEVELS } from 'src/config'

const restrictionSchema = z
  .strictObject({
    expiresAt: z.number().nullable().default(null),
    access_date_min: z.number().nullable().default(null),
    access_date_min_direction: z.enum(['before', 'after']).default('before'),
    access_date_max: z.number().nullable().default(null),
    access_date_max_direction: z.enum(['before', 'after']).default('before'),
    access_date_threshold: z.number().nullable().default(null),
  })
  .prefault({})

const defaultRestrictionsSchema = z
  .strictObject(
    Object.fromEntries(
      ROLE_LEVELS.filter((r) => ![null, 'Restricted'].includes(r)).map(
        (role) => [role.toLowerCase(), restrictionSchema]
      )
    )
  )
  .prefault({})

const restrictionSettingsSchema = z
  .strictObject({
    expiresAt: z.boolean().default(true),
    actions: z.boolean().default(true),
    access_date_min: z.boolean().default(true),
    access_date_max: z.boolean().default(true),
    access_date_threshold: z.boolean().default(true),
  })
  .prefault({})

export const settingsSchemas = {
  siteHelp: z.string().default('help'),
  timeZone: z.string().default('America/Los_Angeles'),
  restriction_settings: restrictionSettingsSchema,
  default_restrictions: defaultRestrictionsSchema,
  smtp_host: z
    .union(
      [
        z.templateLiteral([z.hostname(), ':', z.int().min(1).max(65535)]),
        z.literal(''),
      ],
      {
        error: 'Invalid SMTP host - must contain host and port',
      }
    )
    .default(''),
  smtp_user: z.string().default(''),
  smtp_pass: z.string().default(''),
  smtp_secure: z.boolean().default(false),
}

export const siteSettingsSchema = z.object(settingsSchemas)

export const transformSettings = (settings) => {
  const settingsMap = keyBy(settings, 'id')

  return Object.entries(settingsSchemas).reduce((acc, [key, schema]) => {
    const setting = settingsMap[key] || { id: key }
    // console.error('Transforming setting', key, setting.value)
    setting.value = schema.parse(setting?.value ?? undefined)

    acc.push(setting)
    return acc
  }, [])
}
