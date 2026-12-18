import { useEffect, useEffectEvent, useMemo, useState } from 'react'

import { useApolloClient } from '@apollo/client'

import { dbAuthClient, fetchSession, hardLogOut, useAuth } from 'src/auth'
import { setSessionExpiredHandler } from 'src/lib/ErrorHandler'
import {
  SESSION_CHECK_INTERVAL_MS,
  getSessionStatus,
} from 'src/lib/sessionStatus'

// What we time: the session's id (its absolute expiry, which stays the same for
// its whole life) and when it expires on this client's clock (from the
// relative time left, so clock skew doesn't matter).
const toSession = (user) =>
  user?.sessionExpiresIn == null
    ? null
    : {
        id: user.sessionExpiresAt,
        expiresAt: Date.now() + user.sessionExpiresIn,
      }

/**
 * Tracks the dbAuth session for <SessionManager>: when it will expire, whether
 * it has, and how to get it back without leaving (and unmounting) the page.
 *
 * It never calls Cedar's reauthenticate(): on any failure (even a network
 * blip) that marks us signed out, which unmounts the page and loses unsaved
 * work. Auth state stays as it was at sign-in; this hook keeps its own record
 * of the current session instead, confirmed by the server (fetchSession()).
 */
export const useSessionStatus = () => {
  const client = useApolloClient()
  const { currentUser, isAuthenticated, logOut } = useAuth()
  const [now, setNow] = useState(Date.now)
  // When ErrorHandler reported the session as gone (null = it hasn't).
  const [forcedExpiredAt, setForcedExpiredAt] = useState(null)
  const [dismissedFor, setDismissedFor] = useState(null)

  // The session from sign-in (Cedar's currentUser), unless the server has
  // since confirmed a newer one (signed in again here or in another tab).
  const fromSignIn = useMemo(
    () => toSession(currentUser),
    // Only the session fields matter, not the user object's identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentUser?.sessionExpiresAt, currentUser?.sessionExpiresIn]
  )
  const [renewed, setRenewed] = useState(null)
  const session =
    renewed && !(fromSignIn?.id > renewed.id) ? renewed : fromSignIn
  const sessionId = session?.id ?? null
  const expiresAt = session?.expiresAt ?? null

  const statusAt = (time) =>
    getSessionStatus({ isAuthenticated, now: time, expiresAt, forcedExpiredAt })
  const { status, discardAt } = statusAt(now)

  // A full sign-out: reloads the page, wiping the DOM and the Apollo cache.
  const signOut = () => hardLogOut(logOut)

  // Mark the session as ended (keeps the earliest time if already marked).
  const expire = () => setForcedExpiredAt((at) => at ?? Date.now())

  // The session is back (signed in again, or it never really ended): time the
  // one the server reported, close the dialog, and re-run the page's queries,
  // which may have failed while it was gone.
  const restore = (user) => {
    const next = toSession(user)
    if (next) setRenewed(next)
    setForcedExpiredAt(null)
    client.refetchQueries({ include: 'active' }).catch(() => {})
  }

  // Runs on an interval and whenever the tab regains focus.
  const check = useEffectEvent(async () => {
    // Use the clock, not `now`: after a sleep, or between interval ticks, the
    // last render can predate the expiry.
    const current = statusAt(Date.now())
    setNow(Date.now())

    // While active there's nothing to learn, so don't touch the network.
    if (current.status !== 'warning' && current.status !== 'expired') return

    const session = await fetchSession()
    const user = session.user

    if (session.state === 'signed-out') {
      // The session is gone, whatever our clock says (clocks can disagree).
      expire()
    } else if (user && user.id !== currentUser.id) {
      // Someone else signed in elsewhere: never show them this page.
      window.location.assign('/')
      return
    } else if (user && user.sessionExpiresAt !== sessionId) {
      // Signed in again in another tab: adopt the new session.
      restore(user)
      return
    } else if (user && (expiresAt == null || Date.now() < expiresAt)) {
      // Same session, still valid by the server and by our clock. If it was
      // reported as ended, that was a false alarm (e.g. a network blip).
      if (forcedExpiredAt != null) restore(user)
      return
    }
    // 'unknown' (offline, server error): change nothing, try again next time.

    if (current.status === 'expired' && Date.now() >= current.discardAt) {
      signOut()
    }
  })

  useEffect(() => {
    const id = setInterval(check, SESSION_CHECK_INTERVAL_MS)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
    }
    // `check` is an effect event: it always sees the latest render, and must
    // not be a dependency. (This eslint-plugin-react-hooks version predates
    // useEffectEvent, so it doesn't know that.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Lets ErrorHandler report a session that ended some other way (signed out
  // in another tab, rejected by the API, ...).
  useEffect(() => {
    if (!isAuthenticated) {
      setForcedExpiredAt(null)
      setRenewed(null)
      return
    }
    setSessionExpiredHandler(expire)
    return () => setSessionExpiredHandler(null)
  }, [isAuthenticated])

  // Signs in again in place. Uses the raw dbAuth client: useAuth().logIn()
  // resets auth state first, which would unmount the page.
  const reLogin = async ({ email, password }) => {
    const res = await dbAuthClient.login({ username: email, password })
    if (res.error) return res
    if (res.id !== currentUser.id) {
      window.location.assign('/')
      return res
    }
    // Time the new session as the server reports it. If that check fails,
    // use the expiry from the login response (on the server's clock).
    const session = await fetchSession()
    restore(
      session.state === 'signed-in'
        ? session.user
        : res.sessionExpiresAt && {
            sessionExpiresAt: res.sessionExpiresAt,
            sessionExpiresIn: res.sessionExpiresAt - Date.now(),
          }
    )
    return res
  }

  return {
    status,
    expiresAt,
    discardAt,
    email: currentUser?.email,
    dismissed: dismissedFor === sessionId,
    dismiss:
      status === 'warning' ? () => setDismissedFor(sessionId) : undefined,
    reLogin,
    signOut,
  }
}
