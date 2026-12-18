import { fetchSession, hardLogOut } from './auth'

describe('hardLogOut', () => {
  beforeEach(() => {
    // jsdom can't navigate and logs "Not implemented: navigation" instead.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('calls logOut', async () => {
    const logOut = vi.fn().mockResolvedValue()

    await hardLogOut(logOut)

    expect(logOut).toHaveBeenCalledTimes(1)
  })

  it('still completes when logOut fails (e.g. the session is already gone)', async () => {
    const logOut = vi.fn().mockRejectedValue(new Error('network'))

    await expect(hardLogOut(logOut)).resolves.toBeUndefined()
    expect(logOut).toHaveBeenCalledTimes(1)
  })
})

describe('fetchSession', () => {
  const respond = (json, { ok = true } = {}) =>
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok, json: () => Promise.resolve(json) })
    )

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('asks the GraphQL API for the current user, authenticated by cookies', async () => {
    respond({ data: { cedar: { currentUser: null } } })

    await fetchSession()

    const [, options] = fetch.mock.calls[0]
    expect(options.credentials).toBe('include')
    // No auth headers: they'd come from dbAuth's (cached) getToken().
    expect(options.headers).toEqual({ 'content-type': 'application/json' })
    expect(JSON.parse(options.body).query).toMatch(/cedar \{ currentUser \}/)
  })

  it('is signed-in, with the user, when the API returns one', async () => {
    const user = { id: 42, sessionExpiresAt: 123 }
    respond({ data: { cedar: { currentUser: user } } })

    expect(await fetchSession()).toEqual({ state: 'signed-in', user })
  })

  it('is signed-out when there is no current user (no cookie, or expired)', async () => {
    respond({ data: { cedar: { currentUser: null } } })

    expect(await fetchSession()).toEqual({ state: 'signed-out' })
  })

  it('is unknown when the API returns errors', async () => {
    respond({ data: null, errors: [{ message: 'Database unavailable' }] })

    expect(await fetchSession()).toEqual({ state: 'unknown' })
  })

  it('is unknown for a failed response', async () => {
    respond({}, { ok: false })

    expect(await fetchSession()).toEqual({ state: 'unknown' })
  })

  it('is unknown when offline', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))

    expect(await fetchSession()).toEqual({ state: 'unknown' })
  })
})
