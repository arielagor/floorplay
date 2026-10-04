import { ANY, SEGMENT_DIMENSIONS, segmentKey, type SegmentDimension } from '@floorplay/domain'
import type { Floor, Rule } from './types'

export type SegmentFilter = Partial<Record<SegmentDimension, string>> & { status?: string }

/** Reads the filter from URL search params, ignoring anything unexpected. */
export function parseFilter(params: Record<string, string | string[] | undefined>): SegmentFilter {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? ''
  const filter: SegmentFilter = {}
  for (const d of SEGMENT_DIMENSIONS) {
    const v = one(params[d])
    if (v) filter[d] = v
  }
  const status = one(params.status)
  if (status === 'active' || status === 'paused') filter.status = status
  return filter
}

/**
 * Filtering by a dimension shows rules whose value is exactly that value or
 * the wildcard, because a wildcard rule also applies to that segment. Matching
 * is case-insensitive so "us" finds US.
 */
export function filterRules(rules: readonly Rule[], filter: SegmentFilter): Rule[] {
  return rules.filter((r) => {
    if (filter.status && r.status !== filter.status) return false
    return SEGMENT_DIMENSIONS.every((d) => {
      const want = filter[d]?.toLowerCase()
      if (!want || want === ANY) return true
      const have = r.segment[d].toLowerCase()
      return have === want || have === ANY
    })
  })
}

/** Distinct concrete values per dimension, for the filter dropdowns. */
export function dimensionValues(rules: readonly Rule[]): Record<SegmentDimension, string[]> {
  const out = {} as Record<SegmentDimension, string[]>
  for (const d of SEGMENT_DIMENSIONS) {
    out[d] = [...new Set(rules.map((r) => r.segment[d]).filter((v) => v !== ANY))].sort()
  }
  return out
}

/** Live ad-server floor for each rule's exact segment, so the list shows desired vs actual. */
export function liveFloorFor(rule: Rule, floors: readonly Floor[]): Floor | undefined {
  const key = segmentKey(rule.segment)
  return floors.find((f) => segmentKey(f.segment) === key)
}
