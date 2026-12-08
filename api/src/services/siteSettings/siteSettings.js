import { keyBy, merge } from 'lodash-es'

import { validate } from '@cedarjs/api'
import { UserInputError } from '@cedarjs/graphql-server'

import { encrypt } from 'src/lib/crypto'
import { db } from 'src/lib/db'
import { sendEmail } from 'src/lib/email'
import { updateSettingsCache } from 'src/lib/settingsCache'

import { settingsSchemas, transformSettings } from './siteSettings.validation'

const ENCRYPTED_SETTINGS = ['smtp_pass']
export const ENCRYPTED_SETTING_SENTINEL = '__REDACTED__'

const redactSettings = (settings) => {
  return settings.map((s) => {
    return ENCRYPTED_SETTINGS.includes(s.id)
      ? { ...s, value: s.value ? ENCRYPTED_SETTING_SENTINEL : '' }
      : s
  })
}

const prepareUpdate = (setting, current) => {
  const schema = settingsSchemas[setting.id]
  if (!schema) throw new UserInputError(`Invalid setting id: ${setting.id}`)

  const merged =
    current && typeof current === 'object'
      ? merge({ ...current }, setting.value)
      : setting.value
  const result = schema.safeParse(merged)
  if (!result.success) {
    throw new UserInputError(
      result.error.issues.map((i) => i.message).join(', ')
    )
  }

  const shouldEncrypt =
    ENCRYPTED_SETTINGS.includes(setting.id) && result.data !== ''
  return {
    ...setting,
    value: shouldEncrypt ? encrypt(result.data) : result.data,
    updated_by: { connect: { id: context.currentUser.id } },
  }
}

export const siteSettings = async ({ ids } = {}) => {
  const all = redactSettings(transformSettings(await db.siteSetting.findMany()))
  return ids ? all.filter((s) => ids.includes(s.id)) : all
}

export const siteSetting = async ({ id }) =>
  (await siteSettings({ ids: [id] }))[0] ?? null

export const bulkUpsertSiteSetting = async ({ input }) => {
  await db.$transaction(async (tx) => {
    const current = keyBy(await tx.siteSetting.findMany(), 'id')
    // validate everything before writing anything
    const updates = input
      .filter(
        (setting) =>
          !ENCRYPTED_SETTINGS.includes(setting.id) ||
          (setting.value != null &&
            setting.value !== ENCRYPTED_SETTING_SENTINEL)
      )
      .map((s) => prepareUpdate(s, current[s.id]?.value))
    for (const data of updates) {
      await tx.siteSetting.upsert({
        where: { id: data.id },
        create: data,
        update: data,
      })
    }
  })
  await updateSettingsCache(db)
  return siteSettings()
}

export const updateSiteSetting = async ({ id, input }) => {
  await bulkUpsertSiteSetting({ input: [{ id, ...input }] })
  return siteSetting({ id })
}

export const SiteSetting = {
  updated_by: (_obj, { root }) => {
    return db.siteSetting.findUnique({ where: { id: root?.id } }).updated_by()
  },
}

export const sendTestEmail = async ({ to }) => {
  validate(to, 'Test email address', { presence: true, email: true })
  await sendEmail({
    to,
    subject: 'Memoryhole test email',
    text: 'This is a test email from Memoryhole to verify your email settings are working correctly.',
  })
  return true
}
