import { createAuth, createDbAuthClient } from '@cedarjs/auth-dbauth-web'

export const dbAuthClient = createDbAuthClient()

export const { AuthProvider, useAuth } = createAuth(dbAuthClient)

export const hardLogOut = async (logOut) => {
  await logOut().catch(() => {})
  window.location.assign('/sign-in')
}

const UNKNOWN = { state: 'unknown' }

/**
 * Asks the API who this browser is signed in as, without touching Cedar's
 * auth state (reauthenticate() marks us signed out on any failure, which
 * unmounts the page).
 *
 * The request carries only cookies: the API authenticates it from the dbAuth
 * session cookie, so it doesn't depend on dbAuth's getToken(), which returns
 * null for network errors as well as for "signed out", and caches it.
 *
 * @returns {Promise<{ state: 'signed-in', user: object } |
 *   { state: 'signed-out' } | { state: 'unknown' }>}
 *   `user` is what getCurrentUser returns, including sessionExpiresAt.
 *   'signed-out' also covers a cookie the server has expired. 'unknown' means
 *   we couldn't tell (offline, server error): change nothing, retry later.
 */
export const fetchSession = async () => {
  try {
    const response = await fetch(globalThis.RWJS_API_GRAPHQL_URL, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      // Cedar's own current-user query.
      body: JSON.stringify({
        query: 'query __CEDAR__AUTH_GET_CURRENT_USER { cedar { currentUser } }',
      }),
    })
    if (!response.ok) return UNKNOWN
    const { data, errors } = await response.json()
    if (errors?.length || !data?.cedar) return UNKNOWN
    const user = data.cedar.currentUser
    return user ? { state: 'signed-in', user } : { state: 'signed-out' }
  } catch {
    return UNKNOWN
  }
}
