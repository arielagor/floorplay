// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { floor, rule } from '@/test/fixtures'
import { dimensionValues, filterRules, liveFloorFor, parseFilter } from './filters'

const rules = [
  rule('ctv|US|sports|*', 5_000_000),
  rule('ctv|US|news|*', 4_000_000, { status: 'paused' }),
  rule('ctv|*|sports|magnite', 6_000_000),
  rule('mobile|GB|*|*', 1_000_000),
]

describe('parseFilter', () => {
  it('keeps known dimensions and a valid status, drops the rest', () => {
    expect(parseFilter({ device: 'ctv', geo: ['US', 'CA'], genre: '  ', status: 'bogus', other: 'x' })).toEqual({
      device: 'ctv',
      geo: 'US',
    })
    expect(parseFilter({ status: 'paused' })).toEqual({ status: 'paused' })
  })
})

describe('filterRules', () => {
  it('includes wildcard rules, since they apply to the filtered value too', () => {
    const keys = filterRules(rules, { geo: 'US' }).map((r) => r.segment.geo)
    expect(keys).toEqual(['US', 'US', '*'])
  })

  it('matches case-insensitively and combines dimensions with status', () => {
    expect(filterRules(rules, { geo: 'us', genre: 'sports', status: 'active' })).toHaveLength(2)
    expect(filterRules(rules, { device: 'mobile' })).toHaveLength(1)
    expect(filterRules(rules, { status: 'paused' })).toHaveLength(1)
    expect(filterRules(rules, { device: '*' })).toHaveLength(4)
  })

  it('returns nothing when no rule can apply', () => {
    expect(filterRules(rules, { device: 'tablet' })).toEqual([])
  })
})

describe('dimensionValues and liveFloorFor', () => {
  it('lists distinct concrete values per dimension', () => {
    expect(dimensionValues(rules)).toEqual({
      device: ['ctv', 'mobile'],
      geo: ['GB', 'US'],
      genre: ['news', 'sports'],
      demandPartner: ['magnite'],
    })
  })

  it('finds the ad-server floor for the exact segment only', () => {
    const floors = [floor('ctv|US|sports|*', 4_500_000), floor('ctv|US|*|*', 1_000_000)]
    expect(liveFloorFor(rules[0]!, floors)?.floorMicros).toBe(4_500_000)
    expect(liveFloorFor(rules[1]!, floors)).toBeUndefined()
  })
})
