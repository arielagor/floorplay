// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_FORM_STATE } from './types'

class RedirectSignal extends Error {
  constructor(readonly to: string) {
    super(`redirect ${to}`)
  }
}

const apiMock = {
  createRule: vi.fn(),
  updateRule: vi.fn(),
  deleteRule: vi.fn(),
  createPlan: vi.fn(),
  applyPlan: vi.fn(),
}
const revalidatePath = vi.fn()

vi.mock('next/cache', () => ({ revalidatePath: (p: string) => revalidatePath(p) }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new RedirectSignal(to)
  },
}))
vi.mock('./api', async () => {
  const { ApiRequestError } = await vi.importActual<typeof import('./api')>('./api')
  return { ApiRequestError, api: apiMock, publisherId: () => 'northpoint' }
})
vi.mock('next/server', () => ({ connection: async () => {} }))

const { ApiRequestError } = await import('./api')
const { applyPlanAction, createPlanAction, deleteRuleAction, saveRuleAction } = await import('./actions')

const RULE_ID = '0b6c1f0e-1d2a-4c3b-9e8f-112233445566'
const PLAN_ID = '1b6c1f0e-1d2a-4c3b-9e8f-112233445566'

function form(fields: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

const validRule = { device: 'ctv', geo: 'US', genre: 'sports', floorCpm: '6.25', status: 'active', note: 'NFL' }

async function redirectOf(p: Promise<unknown>): Promise<string> {
  const err = await p.then(
    () => null,
    (e: unknown) => e
  )
  if (!(err instanceof RedirectSignal)) throw new Error(`expected a redirect, got ${String(err)}`)
  return err.to
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('saveRuleAction', () => {
  it('validates before calling the API and keeps the typed values', async () => {
    const state = await saveRuleAction(EMPTY_FORM_STATE, form({ ...validRule, geo: 'USA', floorCpm: 'abc' }))
    expect(apiMock.createRule).not.toHaveBeenCalled()
    expect(Object.keys(state.fieldErrors).sort()).toEqual(['floorMicros', 'geo'])
    expect(state.values.geo).toBe('USA')
  })

  it('creates with micros and redirects to the list', async () => {
    apiMock.createRule.mockResolvedValueOnce({ id: RULE_ID })
    const to = await redirectOf(saveRuleAction(EMPTY_FORM_STATE, form(validRule)))
    expect(to).toBe('/rules?saved=created')
    expect(apiMock.createRule).toHaveBeenCalledWith(
      expect.objectContaining({ publisherId: 'northpoint', floorMicros: 6_250_000, geo: 'US' })
    )
    expect(revalidatePath).toHaveBeenCalledWith('/rules')
  })

  it('updates with the loaded version for optimistic concurrency', async () => {
    apiMock.updateRule.mockResolvedValueOnce({ id: RULE_ID })
    const to = await redirectOf(saveRuleAction(EMPTY_FORM_STATE, form({ ...validRule, id: RULE_ID, expectedVersion: '3' })))
    expect(to).toBe('/rules?saved=updated')
    expect(apiMock.updateRule).toHaveBeenCalledWith(RULE_ID, expect.objectContaining({ expectedVersion: 3 }))
  })

  it('rejects a tampered id without calling the API', async () => {
    const state = await saveRuleAction(EMPTY_FORM_STATE, form({ ...validRule, id: '1 OR 1=1', expectedVersion: '1' }))
    expect(state.message).toMatch(/out of date/)
    expect(apiMock.updateRule).not.toHaveBeenCalled()
  })

  it('maps API 422 field errors and 409 conflicts back onto the form', async () => {
    apiMock.createRule.mockRejectedValueOnce(
      new ApiRequestError(422, [{ message: 'Genre is reserved.', field: 'genre' }])
    )
    let state = await saveRuleAction(EMPTY_FORM_STATE, form(validRule))
    expect(state.fieldErrors).toEqual({ genre: 'Genre is reserved.' })

    apiMock.createRule.mockRejectedValueOnce(
      new ApiRequestError(409, [{ message: 'dup', code: 'E_DUPLICATE_RULE' }])
    )
    state = await saveRuleAction(EMPTY_FORM_STATE, form(validRule))
    expect(state.message).toMatch(/already covers exactly this segment/)
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('lets unexpected errors reach the error boundary', async () => {
    apiMock.createRule.mockRejectedValueOnce(new TypeError('fetch failed'))
    await expect(saveRuleAction(EMPTY_FORM_STATE, form(validRule))).rejects.toThrow('fetch failed')
  })
})

describe('deleteRuleAction and createPlanAction', () => {
  it('deletes and redirects; reports API refusals', async () => {
    apiMock.deleteRule.mockResolvedValueOnce(undefined)
    expect(await redirectOf(deleteRuleAction(EMPTY_FORM_STATE, form({ id: RULE_ID })))).toBe('/rules?saved=deleted')

    apiMock.deleteRule.mockRejectedValueOnce(new ApiRequestError(403, [{ message: 'lacks scope rules:write' }]))
    const state = await deleteRuleAction(EMPTY_FORM_STATE, form({ id: RULE_ID }))
    expect(state.message).toMatch(/lacks scope rules:write/)

    expect((await deleteRuleAction(EMPTY_FORM_STATE, form({ id: 'nope' }))).message).toBe('Unknown rule.')
  })

  it('computes a plan and opens it', async () => {
    apiMock.createPlan.mockResolvedValueOnce({ id: PLAN_ID })
    expect(await redirectOf(createPlanAction(EMPTY_FORM_STATE, form({})))).toBe(`/plans/${PLAN_ID}`)
    apiMock.createPlan.mockRejectedValueOnce(new ApiRequestError(401, [{ message: 'no' }]))
    expect((await createPlanAction(EMPTY_FORM_STATE, form({}))).message).toMatch(/API_TOKEN/)
  })
})

describe('applyPlanAction', () => {
  it('passes the idempotency key and approval through, then shows the job', async () => {
    apiMock.applyPlan.mockResolvedValueOnce({ id: 'job' })
    const to = await redirectOf(
      applyPlanAction(EMPTY_FORM_STATE, form({ planId: PLAN_ID, idempotencyKey: 'web-abcdef12', approveRisky: 'on' }))
    )
    expect(to).toBe(`/plans/${PLAN_ID}?queued=1`)
    expect(apiMock.applyPlan).toHaveBeenCalledWith(PLAN_ID, 'web-abcdef12', true)
  })

  it('rejects a malformed key, and explains a stale plan', async () => {
    const bad = await applyPlanAction(EMPTY_FORM_STATE, form({ planId: PLAN_ID, idempotencyKey: 'short' }))
    expect(bad.message).toMatch(/out of date/)

    apiMock.applyPlan.mockRejectedValueOnce(new ApiRequestError(409, [{ message: 'stale', code: 'E_PLAN_STALE' }]))
    const stale = await applyPlanAction(EMPTY_FORM_STATE, form({ planId: PLAN_ID, idempotencyKey: 'web-abcdef12' }))
    expect(stale.message).toMatch(/Preview a new plan/)
    expect(apiMock.applyPlan).toHaveBeenLastCalledWith(PLAN_ID, 'web-abcdef12', false)
  })
})
