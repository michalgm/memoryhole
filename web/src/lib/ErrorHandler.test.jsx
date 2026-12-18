import { ApolloLink, Observable, execute } from '@apollo/client'
import { parse } from 'graphql'

import { navigate } from '@cedarjs/router'

import { fetchSession } from 'src/auth'
import { globalDisplayError } from 'src/components/utils/SnackBar'

import errorLink, {
  blockExpiredSessionLink,
  setSessionExpiredHandler,
} from './ErrorHandler'

vi.mock('src/auth', () => ({ fetchSession: vi.fn() }))

const STALE = { token: null, headers: { 'auth-provider': 'dbAuth' } }

// Built with parse() rather than gql`` so Cedar's codegen, which validates
// every gql document against the schema, doesn't pick it up.
const QUERY = parse('query ErrorHandlerTestQuery { __typename }')

// Run an operation through a link chain and resolve with its result or error.
const run = (link, context = {}) =>
  new Promise((resolve) => {
    execute(link, { query: QUERY, context }).subscribe({
      next: (result) => resolve({ result }),
      error: (error) => resolve({ error }),
    })
  })

const respondWith = (response) => {
  const terminating = vi.fn(() => Observable.of(response))
  return { terminating, link: new ApolloLink(terminating) }
}

const UNAUTHENTICATED_RESPONSE = {
  data: null,
  errors: [
    { message: 'Not logged in', extensions: { code: 'UNAUTHENTICATED' } },
  ],
}

describe('ErrorHandler', () => {
  let onExpired

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    onExpired = vi.fn()
    setSessionExpiredHandler(onExpired)
    fetchSession.mockResolvedValue({ state: 'signed-out' })
  })

  afterEach(() => {
    setSessionExpiredHandler(null)
    vi.restoreAllMocks()
  })

  describe('blockExpiredSessionLink', () => {
    it('forwards requests that have a token', async () => {
      const { terminating, link } = respondWith({ data: { ok: true } })

      const { result } = await run(blockExpiredSessionLink.concat(link), {
        token: 'abc',
        headers: { 'auth-provider': 'dbAuth', authorization: 'Bearer abc' },
      })

      expect(result).toEqual({ data: { ok: true } })
      expect(terminating).toHaveBeenCalledTimes(1)
      expect(onExpired).not.toHaveBeenCalled()
    })

    it('forwards anonymous requests (no token, no auth-provider header)', async () => {
      const { terminating, link } = respondWith({ data: { ok: true } })

      const { result } = await run(blockExpiredSessionLink.concat(link), {
        token: null,
        headers: {},
      })

      expect(result).toEqual({ data: { ok: true } })
      expect(terminating).toHaveBeenCalledTimes(1)
      expect(onExpired).not.toHaveBeenCalled()
    })

    it('blocks the request and reports expiry when the server confirms no session', async () => {
      const { terminating, link } = respondWith({ data: { ok: true } })

      const { error } = await run(blockExpiredSessionLink.concat(link), STALE)

      expect(error.name).toEqual('SessionExpiredError')
      expect(terminating).not.toHaveBeenCalled()
      expect(onExpired).toHaveBeenCalledTimes(1)
    })

    it('still blocks when no handler is registered', async () => {
      setSessionExpiredHandler(null)
      const { terminating, link } = respondWith({ data: { ok: true } })

      const { error } = await run(blockExpiredSessionLink.concat(link), STALE)

      expect(error.name).toEqual('SessionExpiredError')
      expect(terminating).not.toHaveBeenCalled()
    })

    it('sends the request without the stale header when still signed in', async () => {
      // getToken() also returns null when its own fetch fails; the session
      // cookies still authenticate the request.
      fetchSession.mockResolvedValue({ state: 'signed-in', user: { id: 1 } })
      const seenHeaders = []
      const link = new ApolloLink((operation) => {
        seenHeaders.push(operation.getContext().headers)
        return Observable.of({ data: { ok: true } })
      })

      const { result } = await run(blockExpiredSessionLink.concat(link), {
        token: null,
        headers: { 'auth-provider': 'dbAuth', 'x-other': 'kept' },
      })

      expect(result).toEqual({ data: { ok: true } })
      expect(seenHeaders).toEqual([{ 'x-other': 'kept' }])
      expect(onExpired).not.toHaveBeenCalled()
    })

    it('fails as a connection error, not an expiry, when the server cannot be reached', async () => {
      fetchSession.mockResolvedValue({ state: 'unknown' })
      const { terminating, link } = respondWith({ data: { ok: true } })

      const { error } = await run(blockExpiredSessionLink.concat(link), STALE)

      expect(error.name).not.toEqual('SessionExpiredError')
      expect(error.message).toMatch(/could not reach the server/i)
      expect(terminating).not.toHaveBeenCalled()
      expect(onExpired).not.toHaveBeenCalled()
    })
  })

  describe('errorLink', () => {
    it('shows the connection error when the server cannot be reached', async () => {
      fetchSession.mockResolvedValue({ state: 'unknown' })
      const { link } = respondWith({ data: { ok: true } })

      await run(
        ApolloLink.from([errorLink, blockExpiredSessionLink, link]),
        STALE
      )

      expect(globalDisplayError).toHaveBeenCalledTimes(1)
      expect(onExpired).not.toHaveBeenCalled()
    })

    it('does not show an error for requests blocked as expired', async () => {
      const { link } = respondWith({ data: { ok: true } })

      await run(ApolloLink.from([errorLink, blockExpiredSessionLink, link]), {
        token: null,
        headers: { 'auth-provider': 'dbAuth' },
      })

      expect(globalDisplayError).not.toHaveBeenCalled()
    })

    it('opens the session-expired flow on UNAUTHENTICATED instead of showing an error', async () => {
      const { link } = respondWith(UNAUTHENTICATED_RESPONSE)

      await run(errorLink.concat(link))

      expect(onExpired).toHaveBeenCalledTimes(1)
      expect(globalDisplayError).not.toHaveBeenCalled()
    })

    it('sends signed-out users to sign in, returning them here afterwards', async () => {
      setSessionExpiredHandler(null)
      window.history.pushState({}, '', '/arrests/5?tab=notes')
      const { link } = respondWith(UNAUTHENTICATED_RESPONSE)

      await run(errorLink.concat(link))

      expect(navigate).toHaveBeenCalledWith(
        `/sign-in?redirectTo=${encodeURIComponent('/arrests/5?tab=notes')}`
      )
      expect(globalDisplayError).toHaveBeenCalledWith(
        'Please sign in to continue.'
      )
      window.history.pushState({}, '', '/')
    })

    it('does not redirect when already on the sign-in page', async () => {
      setSessionExpiredHandler(null)
      window.history.pushState({}, '', '/sign-in')
      const { link } = respondWith(UNAUTHENTICATED_RESPONSE)

      await run(errorLink.concat(link))

      expect(navigate).not.toHaveBeenCalled()
      window.history.pushState({}, '', '/')
    })

    it('shows other errors', async () => {
      const { link } = respondWith({
        data: null,
        errors: [{ message: 'Boom', extensions: { code: 'INTERNAL' } }],
      })

      await run(errorLink.concat(link))

      expect(onExpired).not.toHaveBeenCalled()
      expect(globalDisplayError).toHaveBeenCalledTimes(1)
    })
  })
})
