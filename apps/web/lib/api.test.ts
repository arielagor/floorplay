// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/server', () => ({ connection: async () => {} }))

const { ApiRequestError, api, config, request } = await import('./api')

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubEnv('API_URL', 'http://api.test/')
  vi.stubEnv('API_TOKEN', 'secret-token')
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('server-side API client', () => {
  it('sends the bearer token and JSON body from the server', async () => {
    fetchMock.mockResolvedValueOnce(json(202, { data: { id: 'job-1' } }))
    const job = await api.applyPlan('plan-1', 'web-key-123', true)
    expect(job).toEqual({ id: 'job-1' })
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('http://api.test/plans/plan-1/apply')
    const headers = init!.headers as Record<string, string>
    expect(headers.authorization).toBe('Bearer secret-token')
    expect(headers['idempotency-key']).toBe('web-key-123')
    expect(init!.body).toBe(JSON.stringify({ approveRisky: true }))
    expect(init!.cache).toBe('no-store')
  })

  it('throws ApiRequestError carrying the API error list and body', async () => {
    fetchMock.mockResolvedValueOnce(
      json(409, { errors: [{ message: 'stale', code: 'E_VERSION_CONFLICT' }], current: { version: 2 } })
    )
    const error = await api.updateRule('r1', {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiRequestError)
    expect((error as InstanceType<typeof ApiRequestError>).code).toBe('E_VERSION_CONFLICT')
    expect((error as InstanceType<typeof ApiRequestError>).body.current).toEqual({ version: 2 })
  })

  it('copes with a non-JSON error body and a 204', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }))
    await expect(request('GET', '/x')).rejects.toThrow('API request failed (502)')
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(api.deleteRule('r1')).resolves.toBeUndefined()
  })

  it('encodes ids and query values', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: [] }))
    await api.listRules('a b')
    expect(fetchMock.mock.calls[0]![0]).toBe('http://api.test/rules?publisherId=a%20b')
    fetchMock.mockResolvedValueOnce(json(200, { data: [], nextBefore: null }))
    await api.listAudit('northpoint', 42)
    expect(fetchMock.mock.calls[1]![0]).toBe('http://api.test/audit?publisherId=northpoint&limit=25&before=42')
  })

  it('maps each console call to one API route', async () => {
    fetchMock.mockImplementation(async () => json(200, { data: { id: 'x' } }))
    await api.getRule('r1')
    await api.createRule({ a: 1 })
    await api.listFloors('northpoint')
    await api.listPlans('northpoint')
    await api.getPlan('p1')
    await api.createPlan('northpoint')
    await api.getJob('j1')
    await api.listAudit('northpoint')
    const calls = fetchMock.mock.calls.map(([url, init]) => `${init!.method} ${String(url).replace('http://api.test', '')}`)
    expect(calls).toEqual([
      'GET /rules/r1',
      'POST /rules',
      'GET /ad-server/floors?publisherId=northpoint',
      'GET /plans?publisherId=northpoint',
      'GET /plans/p1',
      'POST /plans',
      'GET /jobs/j1',
      'GET /audit?publisherId=northpoint&limit=25',
    ])
  })

  it('refuses to run without configuration', () => {
    vi.stubEnv('API_TOKEN', '')
    expect(() => config()).toThrow(/API_URL and API_TOKEN/)
  })
})
