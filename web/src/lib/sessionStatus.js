export const SESSION_WARNING_MS = 15 * 60 * 1000 // 15 minutes
export const SESSION_CHECK_INTERVAL_MS = 30 * 1000 // 30 seconds
export const EXPIRED_GRACE_MS = 6 * 60 * 60 * 1000 // 6 hours
// export const SESSION_WARNING_MS = 15 * 1000 // 15 minutes
// export const SESSION_CHECK_INTERVAL_MS = 1 * 1000 // 30 seconds
// export const EXPIRED_GRACE_MS = 30 * 1000 // 6 hours

/**
 * The one place that decides where a session stands at a given moment.
 *
 * @param isAuthenticated - whether this tab thinks it's signed in
 * @param now - the time to evaluate at
 * @param expiresAt - when the session times out, on this client's clock
 *   (null if unknown)
 * @param forcedExpiredAt - when the API/ErrorHandler reported the session as
 *   gone (null if it hasn't)
 *
 * @returns {{ status: 'none' | 'active' | 'warning' | 'expired',
 *   expiredAt?: number, discardAt?: number }}
 *   For 'expired', `expiredAt` is when the session actually ended (not when we
 *   noticed), and `discardAt` is when the grace period ends and unsaved work is
 *   thrown away by a full sign-out.
 */
export const getSessionStatus = ({
  isAuthenticated,
  now,
  expiresAt,
  forcedExpiredAt,
}) => {
  if (!isAuthenticated) return { status: 'none' }

  const timedOutAt = expiresAt != null && now >= expiresAt ? expiresAt : null
  const endedAt = [forcedExpiredAt, timedOutAt].filter((t) => t != null)
  if (endedAt.length) {
    const expiredAt = Math.min(...endedAt)
    return {
      status: 'expired',
      expiredAt,
      discardAt: expiredAt + EXPIRED_GRACE_MS,
    }
  }

  if (expiresAt != null && expiresAt - now <= SESSION_WARNING_MS) {
    return { status: 'warning' }
  }
  return { status: 'active' }
}
