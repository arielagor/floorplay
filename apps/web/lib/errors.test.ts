// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { describeApiError } from './errors'
import { formatWhen, jobStatusLabel, planStatusLabel } from './format'

const err = (status: number, code?: string, message = 'api says', body: Record<string, unknown> = {}) => ({
  status,
  errors: [{ message, code }],
  body,
})

describe('describeApiError', () => {
  it('explains a version conflict with who changed it', () => {
    const msg = describeApiError(err(409, 'E_VERSION_CONFLICT', 'x', { current: { version: 3, updatedBy: 'yield-lead' } }))
    expect(msg).toMatch(/by yield-lead/)
    expect(msg).toMatch(/version 3/)
  })

  it.each([
    ['E_DUPLICATE_RULE', /already covers exactly this segment/],
    ['E_PLAN_STALE', /Preview a new plan/],
    ['E_PLAN_BLOCKED', /api says Resolve the conflicts/],
    ['E_APPROVAL_REQUIRED', /Tick the approval box/],
  ])('gives a next step for %s', (code, pattern) => {
    expect(describeApiError(err(409, code))).toMatch(pattern)
  })

  it('falls back by status, then to the API message', () => {
    expect(describeApiError(err(401))).toMatch(/API_TOKEN/)
    expect(describeApiError(err(403, 'E_FORBIDDEN', 'needs plans:approve'))).toMatch(/needs plans:approve/)
    expect(describeApiError(err(404))).toMatch(/Not found/)
    expect(describeApiError(err(500, undefined, 'boom'))).toBe('boom')
    expect(describeApiError({ status: 502, errors: [] })).toBe('Request failed (502).')
  })
})

describe('format helpers', () => {
  it('formats times in UTC, identically on server and client', () => {
    expect(formatWhen('2026-10-01T12:34:56.000Z')).toBe('2026-10-01 12:34 UTC')
    expect(formatWhen('not a date')).toBe('not a date')
  })

  it('labels statuses for people', () => {
    expect(planStatusLabel('stale')).toBe('Out of date')
    expect(jobStatusLabel('dead')).toBe('Gave up after retries')
  })
})
