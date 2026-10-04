import { describe, expect, it } from 'vitest'
import {
  ANY,
  describeSegment,
  formatCpm,
  isScope,
  parseCpmToMicros,
  parseSegmentKey,
  percentChange,
  segmentKey,
  segmentsOverlap,
  specificity,
} from '../src/index.js'
import { seg } from './fixtures.js'

describe('parseCpmToMicros', () => {
  it.each([
    ['4.5', 4_500_000],
    ['4.50', 4_500_000],
    ['12', 12_000_000],
    [' 0.07 ', 70_000],
    ['499.99', 499_990_000],
  ])('parses %s', (input, micros) => {
    expect(parseCpmToMicros(input)).toBe(micros)
  })

  it.each(['', '-2', '1e3', '4.555', 'abc', '4.', '.5', '1000'])('rejects %j', (input) => {
    expect(parseCpmToMicros(input)).toBeNull()
  })

  it('never produces a fractional micro (no float drift)', () => {
    for (let c = 0; c < 2000; c++) {
      const text = `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`
      const micros = parseCpmToMicros(text)!
      expect(Number.isInteger(micros)).toBe(true)
      expect(formatCpm(micros)).toBe(`$${text}`)
    }
  })
})

describe('formatCpm and percentChange', () => {
  it('formats micros as dollars', () => {
    expect(formatCpm(4_500_000)).toBe('$4.50')
    expect(formatCpm(10_000)).toBe('$0.01')
    expect(formatCpm(-1_250_000)).toBe('-$1.25')
  })

  it('computes percent change to one decimal', () => {
    expect(percentChange(5_000_000, 3_500_000)).toBe(-30)
    expect(percentChange(3_000_000, 4_000_000)).toBe(33.3)
    expect(percentChange(0, 1)).toBe(100)
    expect(percentChange(0, 0)).toBe(0)
  })
})

describe('segments', () => {
  it('round-trips a segment key', () => {
    const s = seg('ctv|US|sports|magnite')
    expect(parseSegmentKey(segmentKey(s))).toEqual(s)
  })

  it('rejects a malformed key', () => {
    expect(() => parseSegmentKey('ctv|US|sports')).toThrow(/malformed/)
    expect(() => parseSegmentKey('ctv||sports|x')).toThrow(/malformed/)
  })

  it('counts specificity', () => {
    expect(specificity(seg('*|*|*|*'))).toBe(0)
    expect(specificity(seg('ctv|US|*|*'))).toBe(2)
    expect(specificity(seg('ctv|US|news|pubmatic'))).toBe(4)
  })

  it('detects overlap through wildcards only', () => {
    expect(segmentsOverlap(seg('ctv|US|*|*'), seg('ctv|*|sports|*'))).toBe(true)
    expect(segmentsOverlap(seg('ctv|US|*|*'), seg('ctv|GB|*|*'))).toBe(false)
    expect(segmentsOverlap(seg('mobile|US|*|*'), seg('ctv|US|*|*'))).toBe(false)
  })

  it('describes a segment for humans', () => {
    expect(describeSegment(seg(`ctv|US|${ANY}|${ANY}`))).toBe('ctv / US / any genre / any partner')
  })

  it('knows its scopes', () => {
    expect(isScope('plans:approve')).toBe(true)
    expect(isScope('admin')).toBe(false)
  })
})
