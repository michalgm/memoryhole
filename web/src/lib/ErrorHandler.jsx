import { ApolloLink, Observable } from '@apollo/client'
import { loadDevMessages, loadErrorMessages } from '@apollo/client/dev'
import { onError } from '@apollo/client/link/error'

import { navigate } from '@cedarjs/router'

import { fetchSession } from 'src/auth'
import { globalDisplayError } from 'src/components/utils/SnackBar'

if (process.env.NODE_ENV !== 'production') {
  // Adds messages only in a dev environment
  loadDevMessages()
  loadErrorMessages()
}

// Set by <SessionManager/>, which has access to the auth context.
let onSessionExpired = null

const CONNECTION_ERROR =
  'Could not reach the server. Check your connection and try again.'

class SessionExpiredError extends Error {
  constructor() {
    super('Session expired')
    this.name = 'SessionExpiredError'
  }
}

/**
 * When the dbAuth session expires, getToken() returns null, but Cedar's
 * FetchConfigProvider still adds `auth-provider: dbAuth` (from the stale
 * isAuthenticated state). Sent as-is, the API sees `auth-provider` without an
 * `Authorization` header and 500s.
 *
 * But getToken() also returns null when its own fetch fails, so a null token
 * doesn't prove the session is gone. Ask the server before deciding:
 * - no session: don't send the request; start the session-expired flow.
 * - still signed in: send it without the stale header. The session cookies
 *   (including dbAuth's `auth-provider` cookie) authenticate it on their own.
 * - couldn't tell (offline, server error): fail it as a connection error.
 *
 * `auth-provider` is only set while the client believes it's logged in, so
 * anonymous requests are unaffected. Must run after Cedar's `authMiddleware`.
 */
export const blockExpiredSessionLink = new ApolloLink((operation, forward) => {
  const { token, headers } = operation.getContext()
  if (token || !headers?.['auth-provider']) return forward(operation)

  return new Observable((observer) => {
    let subscription
    fetchSession().then((session) => {
      if (session.state === 'signed-in') {
        // eslint-disable-next-line no-unused-vars
        const { 'auth-provider': _stale, ...rest } = headers
        operation.setContext({ headers: rest })
        subscription = forward(operation).subscribe(observer)
      } else if (session.state === 'signed-out') {
        onSessionExpired?.()
        observer.error(new SessionExpiredError())
      } else {
        observer.error(new Error(CONNECTION_ERROR))
      }
    })
    return () => subscription?.unsubscribe()
  })
})

export const setSessionExpiredHandler = (handler) => {
  onSessionExpired = handler
}

const isUnauthenticated = ({ graphQLErrors, networkError }) =>
  graphQLErrors?.some((e) => e.extensions?.code === 'UNAUTHENTICATED') ||
  networkError?.result?.errors?.some(
    (e) => e.extensions?.code === 'UNAUTHENTICATED'
  ) ||
  networkError?.statusCode === 401

// Nobody is signed in on this tab (no SessionManager handler): send them to
// sign in, and bring them back here afterwards.
const redirectToSignIn = () => {
  const { pathname, search } = window.location
  if (pathname.startsWith('/sign-in')) return
  globalDisplayError('Please sign in to continue.')
  navigate(`/sign-in?redirectTo=${encodeURIComponent(pathname + search)}`)
}

const errorLink = onError((error) => {
  // Already handled by blockExpiredSessionLink.
  if (error.networkError instanceof SessionExpiredError) return
  // Fallback: the API rejected a request we thought was authenticated.
  if (isUnauthenticated(error)) {
    if (onSessionExpired) {
      onSessionExpired()
    } else {
      redirectToSignIn()
    }
    return
  }
  console.error(error)
  globalDisplayError(error)
})

export default errorLink
