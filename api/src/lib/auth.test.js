import {
  SESSION_EXPIRES_SECONDS,
  calcSessionExpiresAt,
} from 'src/functions/auth'

import { getCurrentUser } from './auth'

const NOW = new Date('2026-06-01T12:00:00Z').getTime()

describe('session expiry', () => {
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('calcSessionExpiresAt', () => {
    it('matches the session cookie lifetime', () => {
      expect(calcSessionExpiresAt()).toEqual(
        NOW + SESSION_EXPIRES_SECONDS * 1000
      )
    })

    it('is a finite timestamp in the future', () => {
      const expiresAt = calcSessionExpiresAt()
      expect(Number.isFinite(expiresAt)).toBe(true)
      expect(expiresAt).toBeGreaterThan(NOW)
    })
  })

  describe('getCurrentUser', () => {
    it('throws for an invalid session', async () => {
      await expect(getCurrentUser(null)).rejects.toThrow('Invalid session')
      await expect(getCurrentUser({ id: 'nope' })).rejects.toThrow(
        'Invalid session'
      )
    })

    scenario(
      'returns the time remaining for an unexpired session',
      async (scenario) => {
        const user = await getCurrentUser({
          id: scenario.user.operator.id,
          sessionExpiresAt: NOW + 60_000,
        })

        expect(user.id).toEqual(scenario.user.operator.id)
        expect(user.roles).toEqual(['Operator'])
        expect(user.sessionExpiresIn).toEqual(60_000)
        expect(user.sessionExpiresAt).toEqual(NOW + 60_000)
      }
    )

    scenario('returns null for an expired session', async (scenario) => {
      const user = await getCurrentUser({
        id: scenario.user.operator.id,
        sessionExpiresAt: NOW - 1,
      })

      expect(user).toBeNull()
    })

    scenario(
      'treats a session without an expiry as unknown',
      async (scenario) => {
        const user = await getCurrentUser({ id: scenario.user.operator.id })

        expect(user.id).toEqual(scenario.user.operator.id)
        expect(user.sessionExpiresIn).toBeNull()
        expect(user.sessionExpiresAt).toBeNull()
      }
    )
  })
})
