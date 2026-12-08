import { keyBy } from 'lodash-es'

import { UserInputError } from '@cedarjs/graphql-server'

import { decrypt, isEncrypted } from 'src/lib/crypto'
import { db } from 'src/lib/db'
import { sendEmail } from 'src/lib/email'
import { getSetting } from 'src/lib/settingsCache'

import {
  bulkUpsertSiteSetting,
  ENCRYPTED_SETTING_SENTINEL,
  sendTestEmail,
  siteSetting,
  siteSettings,
  updateSiteSetting,
} from './siteSettings'
import { settingsSchemas } from './siteSettings.validation'

vi.mock('src/lib/email', () => ({
  sendEmail: vi.fn().mockResolvedValue({}),
}))

const getStored = async (id) =>
  (await db.siteSetting.findUnique({ where: { id } }))?.value

beforeEach(() => {
  mockCurrentUser({ name: 'Rob', id: 1 })
  process.env.SETTINGS_ENCRYPTION_KEY =
    'a1b2c3d4e5f6a7b8a1b2c3d4e5f6a7b8a1b2c3d4e5f6a7b8a1b2c3d4e5f6a7b8'
  vi.clearAllMocks()
})

describe('reading settings', () => {
  scenario(
    'siteSettings returns every setting, with defaults for unsaved ones',
    async () => {
      const settings = keyBy(await siteSettings(), 'id')

      expect(Object.keys(settings).sort()).toEqual(
        Object.keys(settingsSchemas).sort()
      )
      expect(settings.siteHelp.value).toEqual('hi')
      // never saved in the scenario
      expect(settings.timeZone.value).toEqual('America/Los_Angeles')
      // stored as a partial object
      expect(settings.restriction_settings.value).toEqual({
        expiresAt: true,
        actions: true,
        access_date_min: true,
        access_date_max: true,
        access_date_threshold: true,
      })
    }
  )

  scenario('siteSetting matches the list entry for that setting', async () => {
    const list = keyBy(await siteSettings(), 'id')

    for (const id of ['siteHelp', 'restriction_settings', 'timeZone']) {
      expect(await siteSetting({ id })).toEqual(list[id])
    }
    expect(await siteSetting({ id: 'not_a_setting' })).toBeNull()
  })
})

describe('saving settings', () => {
  scenario('updateSiteSetting saves the value and who changed it', async () => {
    const result = await updateSiteSetting({
      id: 'siteHelp',
      input: { value: 'new help' },
    })

    expect(result.value).toEqual('new help')
    const stored = await db.siteSetting.findUnique({
      where: { id: 'siteHelp' },
    })
    expect(stored.value).toEqual('new help')
    expect(stored.updated_by_id).toEqual(1)
  })

  scenario('creates the row for a setting that was never saved', async () => {
    expect(await getStored('timeZone')).toBeUndefined()

    await updateSiteSetting({
      id: 'timeZone',
      input: { value: 'America/New_York' },
    })

    expect(await getStored('timeZone')).toEqual('America/New_York')
  })

  scenario(
    'stores the schema-parsed value, with defaults filled in',
    async () => {
      await updateSiteSetting({
        id: 'restriction_settings',
        input: { value: { actions: false } },
      })

      expect(await getStored('restriction_settings')).toEqual({
        expiresAt: true,
        actions: false,
        access_date_min: true,
        access_date_max: true,
        access_date_threshold: true,
      })
    }
  )

  scenario('merges a partial object into the stored value', async () => {
    await bulkUpsertSiteSetting({
      input: [
        {
          id: 'default_restrictions',
          value: { operator: { access_date_threshold: 30 } },
        },
      ],
    })
    await bulkUpsertSiteSetting({
      input: [
        {
          id: 'default_restrictions',
          value: { coordinator: { access_date_threshold: 60 } },
        },
      ],
    })

    const { value } = await siteSetting({ id: 'default_restrictions' })
    expect(value.operator.access_date_threshold).toEqual(30)
    expect(value.coordinator.access_date_threshold).toEqual(60)
    expect(value.admin.access_date_threshold).toBeNull()
  })

  scenario('rejects invalid input as a UserInputError', async () => {
    const cases = [
      [{ id: 'not_a_setting', value: 'x' }, /Invalid setting id/],
      [{ id: 'smtp_host', value: 'invalid-host' }, /Invalid SMTP host/],
      [{ id: 'smtp_host', value: 'host:' }, /Invalid SMTP host/],
      [{ id: 'siteHelp', value: 42 }, /./],
      [{ id: 'smtp_pass', value: 0 }, /./],
      [{ id: 'smtp_pass', value: false }, /./],
      [{ id: 'smtp_pass', value: [] }, /./],
      [{ id: 'smtp_pass', value: { a: 1 } }, /./],
      [{ id: 'restriction_settings', value: { unknown_key: true } }, /./],
    ]

    for (const [setting, message] of cases) {
      const error = await bulkUpsertSiteSetting({ input: [setting] }).catch(
        (e) => e
      )
      expect(error, JSON.stringify(setting)).toBeInstanceOf(UserInputError)
      expect(error.message, JSON.stringify(setting)).toMatch(message)
    }
  })

  scenario('validates every setting before writing any', async () => {
    // Valid settings come before the invalid one, so a write started before
    // validation finished would be in flight when the transaction rolls back
    await expect(
      bulkUpsertSiteSetting({
        input: [
          { id: 'siteHelp', value: 'changed' },
          { id: 'timeZone', value: 'America/Chicago' },
          { id: 'smtp_user', value: 'someone' },
          { id: 'restriction_settings', value: { actions: false } },
          { id: 'smtp_host', value: 'invalid-host' },
        ],
      })
    ).rejects.toThrow(/Invalid SMTP host/)

    // give any orphaned write time to land before checking
    await new Promise((resolve) => setTimeout(resolve, 250))

    const rows = keyBy(await db.siteSetting.findMany(), 'id')
    expect(rows.siteHelp.value).toEqual('hi')
    expect(rows.restriction_settings.value).toEqual({ expiresAt: true })
    expect(rows.timeZone).toBeUndefined()
    expect(rows.smtp_user).toBeUndefined()
  })

  scenario('the settings cache reflects every save', async () => {
    await updateSiteSetting({
      id: 'smtp_host',
      input: { value: 'mail.example.com:25' },
    })
    expect(getSetting('smtp_host')).toEqual('mail.example.com:25')

    await bulkUpsertSiteSetting({
      input: [{ id: 'smtp_host', value: 'mail2.example.com:587' }],
    })
    expect(getSetting('smtp_host')).toEqual('mail2.example.com:587')
  })
})

describe('smtp_pass', () => {
  scenario('is encrypted when stored and redacted when read', async () => {
    const result = await updateSiteSetting({
      id: 'smtp_pass',
      input: { value: 'secret' },
    })

    const stored = await getStored('smtp_pass')
    expect(isEncrypted(stored)).toBe(true)
    expect(decrypt(stored)).toEqual('secret')

    // every way of reading it back is redacted
    expect(result.value).toEqual(ENCRYPTED_SETTING_SENTINEL)
    expect((await siteSetting({ id: 'smtp_pass' })).value).toEqual(
      ENCRYPTED_SETTING_SENTINEL
    )
    const fromList = (await siteSettings()).find((s) => s.id === 'smtp_pass')
    expect(fromList.value).toEqual(ENCRYPTED_SETTING_SENTINEL)
    const fromBulk = (
      await bulkUpsertSiteSetting({ input: [{ id: 'siteHelp', value: 'x' }] })
    ).find((s) => s.id === 'smtp_pass')
    expect(fromBulk.value).toEqual(ENCRYPTED_SETTING_SENTINEL)

    // the settings cache keeps the ciphertext; sendEmail decrypts it
    expect(decrypt(getSetting('smtp_pass'))).toEqual('secret')
  })

  scenario('reads back as "" when not set', async () => {
    expect((await siteSetting({ id: 'smtp_pass' })).value).toEqual('')
  })

  scenario('handles each kind of incoming value', async () => {
    // [incoming value, expected stored password afterwards]
    const cases = [
      ['new-password', 'new-password'],
      [ENCRYPTED_SETTING_SENTINEL, 'original-password'],
      [null, 'original-password'],
      [undefined, 'original-password'],
      ['', ''],
    ]

    for (const [value, expected] of cases) {
      await updateSiteSetting({
        id: 'smtp_pass',
        input: { value: 'original-password' },
      })

      const result = await updateSiteSetting({
        id: 'smtp_pass',
        input: { value },
      })

      const stored = await getStored('smtp_pass')
      const plain = stored === '' ? '' : decrypt(stored)
      expect(plain, `value: ${value}`).toEqual(expected)
      expect(result.value, `value: ${value}`).toEqual(
        expected === '' ? '' : ENCRYPTED_SETTING_SENTINEL
      )
    }
  })
})

describe('sendTestEmail', () => {
  scenario('sends an email and returns true', async () => {
    const result = await sendTestEmail({ to: 'test@example.com' })

    expect(result).toBe(true)
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'test@example.com' })
    )
  })

  scenario('rejects an invalid address', async () => {
    await expect(sendTestEmail({ to: 'not-an-email' })).rejects.toThrow(
      /Test email address/i
    )
    await expect(sendTestEmail({ to: '' })).rejects.toThrow(
      /Test email address/i
    )
    expect(sendEmail).not.toHaveBeenCalled()
  })
})
