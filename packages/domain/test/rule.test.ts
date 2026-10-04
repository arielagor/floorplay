import { describe, expect, it } from 'vitest'
import { validateRuleInput, type RuleInput } from '../src/index.js'

const base: RuleInput = {
  publisherId: 'northpoint',
  device: 'ctv',
  geo: 'us',
  genre: 'Sports',
  demandPartner: '',
  floorMicros: 4_500_000,
}

describe('validateRuleInput', () => {
  it('normalises a valid rule', () => {
    const r = validateRuleInput({ ...base, note: '  Q4 sports demand is strong  ' })
    expect(r).toEqual({
      ok: true,
      value: {
        publisherId: 'northpoint',
        segment: { device: 'ctv', geo: 'US', genre: 'sports', demandPartner: '*' },
        floorMicros: 4_500_000,
        status: 'active',
        note: 'Q4 sports demand is strong',
      },
    })
  })

  it('returns every field error at once', () => {
    const r = validateRuleInput({
      publisherId: 'North Point',
      device: 'fridge',
      geo: 'USA',
      genre: 'drama!',
      demandPartner: 'Bad Partner',
      floorMicros: 4.5,
      status: 'archived',
      note: 'x'.repeat(281),
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(Object.keys(r.errors).sort()).toEqual(
      ['demandPartner', 'device', 'floorMicros', 'genre', 'geo', 'note', 'publisherId', 'status'].sort(),
    )
  })

  it.each([
    [9_999, false],
    [10_000, true],
    [500_000_000, true],
    [500_000_001, false],
  ])('floor bound %d -> ok=%s', (floorMicros, ok) => {
    expect(validateRuleInput({ ...base, floorMicros }).ok).toBe(ok)
  })

  it('rejects an active all-wildcard rule but allows it paused', () => {
    const all = { ...base, device: '*', geo: '', genre: '*', demandPartner: '*' }
    const active = validateRuleInput(all)
    expect(active.ok).toBe(false)
    if (!active.ok) expect(active.errors.device).toMatch(/at least one segment dimension/)
    expect(validateRuleInput({ ...all, status: 'paused' }).ok).toBe(true)
  })

  it('rejects NaN and Infinity floors', () => {
    expect(validateRuleInput({ ...base, floorMicros: Number.NaN }).ok).toBe(false)
    expect(validateRuleInput({ ...base, floorMicros: Number.POSITIVE_INFINITY }).ok).toBe(false)
  })
})
