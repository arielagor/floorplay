import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BACKOFF,
  backoffDelayMs,
  isRetryableStatus,
  nextDelayMs,
  summarizeOutcomes,
} from '../src/index.js'

describe('backoff', () => {
  it('grows exponentially up to the cap (upper bound with random=~1)', () => {
    const top = () => 0.999999
    const policy = { baseMs: 100, capMs: 1_000, maxAttempts: 10 }
    expect([1, 2, 3, 4, 5, 6].map((a) => backoffDelayMs(a, policy, top))).toEqual([99, 199, 399, 799, 999, 999])
  })

  it('is fully jittered (random=0 gives 0)', () => {
    expect(backoffDelayMs(4, DEFAULT_BACKOFF, () => 0)).toBe(0)
  })

  it('stays within [0, cap] for many random draws', () => {
    for (let i = 0; i < 1000; i++) {
      const d = backoffDelayMs(1 + (i % 12))
      expect(d).toBeGreaterThanOrEqual(0)
      expect(d).toBeLessThanOrEqual(DEFAULT_BACKOFF.capMs)
    }
  })

  it('prefers Retry-After but caps it', () => {
    expect(nextDelayMs(1, 1_500, DEFAULT_BACKOFF, () => 0.5)).toBe(1_500)
    expect(nextDelayMs(1, 3_600_000, DEFAULT_BACKOFF, () => 0.5)).toBe(DEFAULT_BACKOFF.capMs)
    expect(nextDelayMs(2, null, { baseMs: 100, capMs: 1000, maxAttempts: 3 }, () => 0.5)).toBe(100)
  })
})

describe('isRetryableStatus', () => {
  it.each([
    [429, true],
    [500, true],
    [503, true],
    [599, true],
    [400, false],
    [404, false],
    [409, false],
    [200, false],
  ])('%d -> %s', (status, expected) => {
    expect(isRetryableStatus(status)).toBe(expected)
  })
})

describe('summarizeOutcomes', () => {
  it('rolls up per-op outcomes', () => {
    expect(summarizeOutcomes(['applied', 'applied'])).toBe('applied')
    expect(summarizeOutcomes(['applied', 'failed'])).toBe('partially_applied')
    expect(summarizeOutcomes(['failed'])).toBe('failed')
    expect(summarizeOutcomes([])).toBe('applied')
  })
})
