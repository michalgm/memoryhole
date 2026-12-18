import {
  EXPIRED_GRACE_MS,
  SESSION_WARNING_MS,
  getSessionStatus,
} from './sessionStatus'

const NOW = new Date('2026-06-01T12:00:00Z').getTime()
const MINUTE = 60 * 1000

const status = (overrides) =>
  getSessionStatus({
    isAuthenticated: true,
    now: NOW,
    expiresAt: null,
    forcedExpiredAt: null,
    ...overrides,
  })

describe('getSessionStatus', () => {
  it('is none when signed out, whatever the times say', () => {
    expect(
      status({
        isAuthenticated: false,
        expiresAt: NOW - 1,
        forcedExpiredAt: NOW,
      })
    ).toEqual({ status: 'none' })
  })

  it('is active when the expiry is unknown', () => {
    expect(status({ expiresAt: null })).toEqual({ status: 'active' })
  })

  it('is active with plenty of time left', () => {
    expect(status({ expiresAt: NOW + 60 * MINUTE })).toEqual({
      status: 'active',
    })
  })

  it('warns from the warning threshold until expiry', () => {
    expect(status({ expiresAt: NOW + SESSION_WARNING_MS + 1 }).status).toBe(
      'active'
    )
    expect(status({ expiresAt: NOW + SESSION_WARNING_MS }).status).toBe(
      'warning'
    )
    expect(status({ expiresAt: NOW + 1 }).status).toBe('warning')
  })

  it('expires exactly at the expiry time, dated from the expiry', () => {
    expect(status({ expiresAt: NOW })).toEqual({
      status: 'expired',
      expiredAt: NOW,
      discardAt: NOW + EXPIRED_GRACE_MS,
    })
  })

  it('dates expiry from when the session ended, not from when it is checked', () => {
    // e.g. checked on waking up an hour after the session ended
    const expiresAt = NOW - 60 * MINUTE
    expect(status({ expiresAt })).toEqual({
      status: 'expired',
      expiredAt: expiresAt,
      discardAt: expiresAt + EXPIRED_GRACE_MS,
    })
  })

  it('expires when forced, even with time left', () => {
    const forcedExpiredAt = NOW - MINUTE
    expect(status({ expiresAt: NOW + 60 * MINUTE, forcedExpiredAt })).toEqual({
      status: 'expired',
      expiredAt: forcedExpiredAt,
      discardAt: forcedExpiredAt + EXPIRED_GRACE_MS,
    })
  })

  it('uses whichever ended first when both forced and timed out', () => {
    expect(
      status({ expiresAt: NOW - 10 * MINUTE, forcedExpiredAt: NOW - MINUTE })
        .expiredAt
    ).toBe(NOW - 10 * MINUTE)
    expect(
      status({ expiresAt: NOW - MINUTE, forcedExpiredAt: NOW - 10 * MINUTE })
        .expiredAt
    ).toBe(NOW - 10 * MINUTE)
  })
})
