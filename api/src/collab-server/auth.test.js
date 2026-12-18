import { encryptSession } from '@cedarjs/auth-dbauth-api'

import { JWTAuthExtension } from './auth'

const NOW = new Date('2026-06-01T12:00:00Z').getTime()

// A request carrying a dbAuth session cookie, as Hocuspocus hands it over.
const payloadFor = (sessionData) => {
  const cookie = `session_8911=${encryptSession(
    `${JSON.stringify(sessionData)};csrf-token`
  )}`
  return {
    // No such document yet: defaults allow an Operator to read and edit.
    documentName: 'collab-auth-test',
    context: {},
    requestHeaders: new Headers({ cookie }),
    connectionConfig: { readOnly: false },
  }
}

const authenticate = (payload) => new JWTAuthExtension().onAuthenticate(payload)

describe('collab-server JWTAuthExtension', () => {
  beforeEach(() => {
    process.env.SESSION_SECRET ||= 'collab-auth-test-secret-0123456789abcdef'
    vi.spyOn(Date, 'now').mockReturnValue(NOW)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  scenario('authenticates an unexpired session', async (scenario) => {
    const payload = payloadFor({
      id: scenario.user.operator.id,
      sessionExpiresAt: NOW + 60_000,
    })

    const { user } = await authenticate(payload)

    expect(user.id).toEqual(scenario.user.operator.id)
    expect(payload.context.userId).toEqual(scenario.user.operator.id)
    expect(payload.context.canEdit).toBe(true)
  })

  scenario('rejects an expired session', async (scenario) => {
    // e.g. a replayed cookie, or a client that ignored the cookie's Expires
    const payload = payloadFor({
      id: scenario.user.operator.id,
      sessionExpiresAt: NOW - 1,
    })

    await expect(authenticate(payload)).rejects.toThrow('Authentication failed')
    expect(payload.context.userId).toBeUndefined()
  })

  scenario(
    'authenticates a session with no recorded expiry (cookie lifetime still applies)',
    async (scenario) => {
      const payload = payloadFor({ id: scenario.user.operator.id })

      const { user } = await authenticate(payload)

      expect(user.id).toEqual(scenario.user.operator.id)
    }
  )

  it('rejects a request without a session cookie', async () => {
    const payload = {
      ...payloadFor({ id: 1 }),
      requestHeaders: new Headers(),
    }

    await expect(authenticate(payload)).rejects.toThrow(
      'Session cookie required'
    )
  })

  describe('after the connection is open', () => {
    const handleMessage = (context) =>
      new JWTAuthExtension().beforeHandleMessage({ context })

    scenario(
      'accepts messages until the session expires, then closes the connection',
      async (scenario) => {
        const payload = payloadFor({
          id: scenario.user.operator.id,
          sessionExpiresAt: NOW + 60_000,
        })
        await authenticate(payload)

        await expect(handleMessage(payload.context)).resolves.toBeUndefined()

        // A minute later, on the same open connection.
        Date.now.mockReturnValue(NOW + 60_001)
        const rejection = handleMessage(payload.context)

        // Hocuspocus closes the connection with this code/reason.
        await expect(rejection).rejects.toMatchObject({
          code: 4401,
          reason: 'Session expired',
        })
      }
    )

    it('leaves sessions with no recorded expiry alone', async () => {
      await expect(
        handleMessage({ user: { id: 1, sessionExpiresAt: null } })
      ).resolves.toBeUndefined()
    })
  })
})
