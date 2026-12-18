import userEvent from '@testing-library/user-event'

import { act, fireEvent, screen, waitFor } from '@cedarjs/testing/web'

import { _getMockDisplayError } from 'src/components/utils/SnackBar'
import { render } from 'src/test/utils/testUtils'

import SessionManager from './SessionManager'

const mocks = vi.hoisted(() => ({
  auth: {},
  login: vi.fn(),
  fetchSession: vi.fn(),
  hardLogOut: vi.fn(),
  refetchQueries: vi.fn(),
  setSessionExpiredHandler: vi.fn(),
}))

vi.mock('src/auth', () => ({
  useAuth: () => mocks.auth,
  dbAuthClient: { login: mocks.login },
  hardLogOut: mocks.hardLogOut,
  fetchSession: mocks.fetchSession,
}))

vi.mock('src/lib/ErrorHandler', () => ({
  setSessionExpiredHandler: mocks.setSessionExpiredHandler,
}))

vi.mock('@apollo/client', async (importOriginal) => ({
  ...(await importOriginal()),
  useApolloClient: () => ({ refetchQueries: mocks.refetchQueries }),
}))

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const GRACE = 6 * HOUR // EXPIRED_GRACE_MS
const SESSION_ID = 1_900_000_000_000
const USER = { id: 1, email: 'operator@example.com', name: 'Operator' }

const setAuth = ({ sessionExpiresIn, isAuthenticated = true } = {}) => {
  mocks.auth = {
    isAuthenticated,
    currentUser: isAuthenticated
      ? {
          ...USER,
          sessionExpiresIn,
          // Absolute expiry from the server; stable for the session's life.
          sessionExpiresAt: sessionExpiresIn == null ? null : SESSION_ID,
        }
      : null,
    // Never called by SessionManager (it can unmount the page); kept so tests
    // can assert that.
    reauthenticate: vi.fn().mockResolvedValue(),
    logOut: vi.fn(),
  }
}

const SIGNED_OUT = { state: 'signed-out' }
const UNKNOWN = { state: 'unknown' }
const signedInAs = (user) => ({ state: 'signed-in', user })

// The server's view of a newer session for this user (signed in again here or
// in another tab).
const RENEWED = signedInAs({
  ...USER,
  sessionExpiresAt: SESSION_ID + 1,
  sessionExpiresIn: 6 * HOUR,
})
const renewSessionElsewhere = () =>
  mocks.fetchSession.mockResolvedValue(RENEWED)

const focusWindow = () =>
  act(async () => {
    fireEvent.focus(window)
  })

// The handler SessionManager most recently registered with ErrorHandler.
const triggerForcedExpiry = () => {
  const handler = mocks.setSessionExpiredHandler.mock.calls
    .map(([h]) => h)
    .findLast(Boolean)
  act(() => handler())
}

const signIn = async (password = 'hunter22') => {
  await userEvent.type(screen.getByLabelText(/password/i), password)
  await userEvent.click(screen.getByRole('button', { name: 'Sign In' }))
}

describe('SessionManager', () => {
  beforeEach(() => {
    mocks.login.mockReset()
    // By default the server agrees: same user, same session.
    mocks.fetchSession
      .mockReset()
      .mockResolvedValue(signedInAs({ ...USER, sessionExpiresAt: SESSION_ID }))
    mocks.hardLogOut.mockReset()
    mocks.refetchQueries.mockReset().mockResolvedValue([])
    mocks.setSessionExpiredHandler.mockReset()
  })

  describe('when the dialog stays closed', () => {
    it('when nobody is signed in, even with an expired session time', () => {
      setAuth({ isAuthenticated: false, sessionExpiresIn: -1 })
      render(<SessionManager />)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('when the session has no known expiry', () => {
      setAuth({ sessionExpiresIn: null })
      render(<SessionManager />)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('when plenty of time is left', () => {
      setAuth({ sessionExpiresIn: 60 * MINUTE })
      render(<SessionManager />)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  describe('warning', () => {
    beforeEach(() => setAuth({ sessionExpiresIn: 2 * MINUTE }))

    it('warns shortly before expiry and can be dismissed', async () => {
      render(<SessionManager />)

      expect(screen.getByText('Session Will Expire Soon')).toBeInTheDocument()

      await userEvent.click(screen.getByTestId('CloseIcon'))
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )
    })

    it('stays dismissed when the session is re-checked', async () => {
      render(<SessionManager />)
      await userEvent.click(screen.getByTestId('CloseIcon'))
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )

      await act(async () => {
        fireEvent.focus(window)
      })

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('re-checks with the server, but leaves auth alone while it is the same session', async () => {
      render(<SessionManager />)

      await focusWindow()

      expect(mocks.fetchSession).toHaveBeenCalled()
      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
      expect(screen.getByText('Session Will Expire Soon')).toBeInTheDocument()
    })

    it('adopts a session renewed in another tab', async () => {
      renewSessionElsewhere()
      render(<SessionManager />)

      await focusWindow()

      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )
      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
    })

    it('times the renewed session, warning again only before it expires', async () => {
      renewSessionElsewhere()
      render(<SessionManager />)
      await focusWindow()
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )

      // Cedar's currentUser still has the old session; it must not win.
      await focusWindow()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('pre-fills the signed-in email', () => {
      render(<SessionManager />)
      expect(screen.getByLabelText(/email/i)).toHaveValue(USER.email)
    })
  })

  describe('expired', () => {
    it('shows a dialog that cannot be dismissed once the timer runs out', async () => {
      setAuth({ sessionExpiresIn: -1 })
      render(<SessionManager />)

      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()
      expect(screen.queryByTestId('CloseIcon')).not.toBeInTheDocument()

      await userEvent.keyboard('{Escape}')
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('opens when ErrorHandler reports an expired session', () => {
      setAuth({ sessionExpiresIn: 60 * MINUTE })
      render(<SessionManager />)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      triggerForcedExpiry()

      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()
    })

    it('only registers the ErrorHandler hook while signed in', () => {
      setAuth({ isAuthenticated: false })
      render(<SessionManager />)

      const registered = mocks.setSessionExpiredHandler.mock.calls.filter(
        ([h]) => h
      )
      expect(registered).toHaveLength(0)
    })

    it('offers a way to sign out', async () => {
      setAuth({ sessionExpiresIn: -1 })
      render(<SessionManager />)

      await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))

      // A full sign-out reloads the page, wiping the DOM and Apollo cache.
      expect(mocks.hardLogOut).toHaveBeenCalledWith(mocks.auth.logOut)
    })
  })

  describe('signing in again', () => {
    beforeEach(() => setAuth({ sessionExpiresIn: 60 * MINUTE }))

    it('restores the session in place for the same user', async () => {
      mocks.login.mockResolvedValue({ id: USER.id })
      render(<SessionManager />)
      triggerForcedExpiry()

      await signIn()

      expect(mocks.login).toHaveBeenCalledWith({
        username: USER.email,
        password: 'hunter22',
      })
      expect(mocks.refetchQueries).toHaveBeenCalledWith({ include: 'active' })
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )
      // reauthenticate() can unmount the page if its own request fails.
      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
    })

    it('times the new session after the old one ran out', async () => {
      setAuth({ sessionExpiresIn: -1 })
      mocks.login.mockResolvedValue({ id: USER.id })
      renewSessionElsewhere() // what the server reports after the login
      render(<SessionManager />)
      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()

      await signIn()

      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )
    })

    it('falls back to the login response for the new expiry when the check fails', async () => {
      setAuth({ sessionExpiresIn: -1 })
      mocks.login.mockResolvedValue({
        id: USER.id,
        sessionExpiresAt: SESSION_ID + 1,
      })
      mocks.fetchSession.mockResolvedValue(UNKNOWN)
      render(<SessionManager />)

      await signIn()

      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )
    })

    it('closes even if refetching queries fails', async () => {
      mocks.login.mockResolvedValue({ id: USER.id })
      mocks.refetchQueries.mockRejectedValue(new Error('refetch failed'))
      render(<SessionManager />)
      triggerForcedExpiry()

      await signIn()

      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )
      expect(_getMockDisplayError()).not.toHaveBeenCalled()
    })

    it('shows the error and stays open when sign-in fails', async () => {
      mocks.login.mockResolvedValue({ error: 'Login failed' })
      render(<SessionManager />)
      triggerForcedExpiry()

      await signIn('wrong')

      expect(_getMockDisplayError()).toHaveBeenCalledWith('Login failed')
      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()
    })

    it('does not restore the page for a different user', async () => {
      // jsdom can't navigate; it just logs. The page reload itself isn't
      // observable here, so assert the in-place restore was skipped.
      vi.spyOn(console, 'error').mockImplementation(() => {})
      mocks.login.mockResolvedValue({ id: 999 })
      render(<SessionManager />)
      triggerForcedExpiry()

      await signIn()

      await waitFor(() => expect(mocks.login).toHaveBeenCalled())
      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
      expect(mocks.refetchQueries).not.toHaveBeenCalled()
    })
  })

  describe('re-checking the session', () => {
    it('does not touch auth or the network while the session is active', async () => {
      setAuth({ sessionExpiresIn: 60 * MINUTE })
      render(<SessionManager />)

      await focusWindow()

      expect(mocks.fetchSession).not.toHaveBeenCalled()
      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
    })

    it('does not refresh auth once expired, which would sign out and unmount the page', async () => {
      setAuth({ sessionExpiresIn: -1 })
      mocks.fetchSession.mockResolvedValue(SIGNED_OUT)
      render(<SessionManager />)

      await focusWindow()

      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()
    })

    it('shows the expired dialog, not a sign-out, when the cookie is gone early (fast clock)', async () => {
      setAuth({ sessionExpiresIn: 2 * MINUTE })
      mocks.fetchSession.mockResolvedValue(SIGNED_OUT)
      render(<SessionManager />)
      expect(screen.getByText('Session Will Expire Soon')).toBeInTheDocument()

      await focusWindow()

      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()
      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
      expect(mocks.hardLogOut).not.toHaveBeenCalled()
    })

    it('shows the expired dialog when the server has already expired the session (slow clock)', async () => {
      setAuth({ sessionExpiresIn: 2 * MINUTE })
      mocks.fetchSession.mockResolvedValue(SIGNED_OUT)
      render(<SessionManager />)

      await focusWindow()

      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()
      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
    })

    it('changes nothing when the server cannot be reached', async () => {
      setAuth({ sessionExpiresIn: 2 * MINUTE })
      mocks.fetchSession.mockResolvedValue(UNKNOWN)
      render(<SessionManager />)

      await focusWindow()

      expect(screen.getByText('Session Will Expire Soon')).toBeInTheDocument()
      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
    })

    it('recovers when the same user signs in again in another tab', async () => {
      setAuth({ sessionExpiresIn: 60 * MINUTE })
      render(<SessionManager />)
      triggerForcedExpiry()
      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()

      renewSessionElsewhere()
      await focusWindow()

      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )
      // Queries that failed while the session was gone run again.
      expect(mocks.refetchQueries).toHaveBeenCalledWith({ include: 'active' })
      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
      expect(mocks.hardLogOut).not.toHaveBeenCalled()
    })

    it('clears a false alarm when the server says the session is still valid', async () => {
      // e.g. a request failed during a network blip and reported expiry
      setAuth({ sessionExpiresIn: 60 * MINUTE })
      render(<SessionManager />)
      triggerForcedExpiry()
      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()

      await focusWindow()

      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )
      expect(mocks.refetchQueries).toHaveBeenCalledWith({ include: 'active' })
      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
      expect(mocks.hardLogOut).not.toHaveBeenCalled()
    })

    it('does not refetch queries when the session was never reported gone', async () => {
      setAuth({ sessionExpiresIn: 2 * MINUTE })
      render(<SessionManager />)

      await focusWindow()

      expect(mocks.refetchQueries).not.toHaveBeenCalled()
    })

    it('does not clear an expiry the server confirms', async () => {
      setAuth({ sessionExpiresIn: 60 * MINUTE })
      mocks.fetchSession.mockResolvedValue(SIGNED_OUT)
      render(<SessionManager />)
      triggerForcedExpiry()

      await focusWindow()

      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()
    })

    it('does not restore the page when another tab signed in as someone else', async () => {
      // jsdom can't navigate; it logs instead. Assert no in-place restore.
      vi.spyOn(console, 'error').mockImplementation(() => {})
      setAuth({ sessionExpiresIn: 60 * MINUTE })
      render(<SessionManager />)
      triggerForcedExpiry()

      mocks.fetchSession.mockResolvedValue(signedInAs({ id: 999 }))
      await focusWindow()

      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()
      vi.restoreAllMocks()
    })
  })

  describe('grace period after expiry', () => {
    const T0 = new Date('2026-06-01T12:00:00Z').getTime()
    let clock

    // Move the clock, then fire focus so SessionManager re-checks.
    const advanceTo = async (time) => {
      clock = time
      await act(async () => {
        fireEvent.focus(window)
      })
    }

    beforeEach(() => {
      clock = T0
      vi.spyOn(Date, 'now').mockImplementation(() => clock)
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('keeps the page until the grace period ends, then fully signs out', async () => {
      setAuth({ sessionExpiresIn: 0 })
      render(<SessionManager />)
      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()

      await advanceTo(T0 + GRACE - 1)
      expect(mocks.hardLogOut).not.toHaveBeenCalled()

      await advanceTo(T0 + GRACE)
      expect(mocks.hardLogOut).toHaveBeenCalledWith(mocks.auth.logOut)
    })

    it('still signs out at the end of the grace period when offline', async () => {
      setAuth({ sessionExpiresIn: 0 })
      mocks.fetchSession.mockResolvedValue(UNKNOWN)
      render(<SessionManager />)

      await advanceTo(T0 + GRACE)

      expect(mocks.hardLogOut).toHaveBeenCalled()
    })

    it('signs out on the first check after waking from a long sleep', async () => {
      setAuth({ sessionExpiresIn: 0 })
      render(<SessionManager />)

      await advanceTo(T0 + 3 * GRACE)

      expect(mocks.hardLogOut).toHaveBeenCalled()
    })

    it('counts the grace period from expiry, not from login', async () => {
      setAuth({ sessionExpiresIn: 4 * HOUR })
      render(<SessionManager />)

      await advanceTo(T0 + 4 * HOUR) // session expires now
      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()

      await advanceTo(T0 + 4 * HOUR + GRACE - 1)
      expect(mocks.hardLogOut).not.toHaveBeenCalled()

      await advanceTo(T0 + 4 * HOUR + GRACE)
      expect(mocks.hardLogOut).toHaveBeenCalled()
    })

    it('tells the user when unsaved work will be discarded', () => {
      setAuth({ sessionExpiresIn: 0 })
      render(<SessionManager />)

      const discardAt = new Date(T0 + GRACE).toLocaleTimeString()
      expect(
        screen.getByText(new RegExp(`preserved until ${discardAt}`))
      ).toBeInTheDocument()
    })

    it('restarts the grace period after signing in again', async () => {
      setAuth({ sessionExpiresIn: 24 * HOUR })
      mocks.login.mockResolvedValue({ id: USER.id })
      // The session really is gone (not a false alarm).
      mocks.fetchSession.mockResolvedValue(SIGNED_OUT)
      render(<SessionManager />)

      triggerForcedExpiry()
      await advanceTo(T0 + GRACE - MINUTE)
      await signIn()
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      )

      // Expire again later; the old expiry time must not carry over.
      triggerForcedExpiry()
      await advanceTo(T0 + GRACE + MINUTE)
      expect(mocks.hardLogOut).not.toHaveBeenCalled()

      await advanceTo(T0 + 2 * GRACE)
      expect(mocks.hardLogOut).toHaveBeenCalled()
    })

    it('does not refresh auth on the first check after the session runs out', async () => {
      // The last render still had the session active; the check must use the
      // clock, or reauthenticate() would sign us out and unmount the page.
      setAuth({ sessionExpiresIn: MINUTE })
      render(<SessionManager />)

      await advanceTo(T0 + 2 * MINUTE)

      expect(mocks.auth.reauthenticate).not.toHaveBeenCalled()
      expect(screen.getByText('Session Has Expired')).toBeInTheDocument()
    })

    it('runs the grace period from the actual expiry, even if asleep at the time', async () => {
      setAuth({ sessionExpiresIn: HOUR })
      render(<SessionManager />)

      // Wake up exactly one grace period after the session ended.
      await advanceTo(T0 + HOUR + GRACE)

      expect(mocks.hardLogOut).toHaveBeenCalledTimes(1)
    })

    it('does not sign out while the session is still active', async () => {
      setAuth({ sessionExpiresIn: 24 * HOUR })
      render(<SessionManager />)

      await advanceTo(T0 + 2 * GRACE)

      expect(mocks.hardLogOut).not.toHaveBeenCalled()
    })
  })
})
