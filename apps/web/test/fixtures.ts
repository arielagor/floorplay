import { MANAGED_BY, computePlan, parseSegmentKey, type FloorRule } from '@floorplay/domain'
import type { Floor, Plan, Rule } from '@/lib/types'

let n = 0
export function rule(key: string, floorMicros: number, extra: Partial<FloorRule> = {}): Rule {
  n += 1
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    publisherId: 'northpoint',
    segment: parseSegmentKey(key),
    floorMicros,
    status: 'active',
    note: '',
    version: 1,
    updatedBy: 'console',
    updatedAt: '2026-10-01T12:00:00.000Z',
    ...extra,
  }
}

export function floor(key: string, floorMicros: number, managedBy: string | null = MANAGED_BY): Floor {
  return { segment: parseSegmentKey(key), floorMicros, managedBy }
}

/** A plan computed by the real domain planner, wrapped in the API envelope. */
export function plan(rules: Rule[], current: Floor[], extra: Partial<Plan> = {}): Plan {
  const computed = computePlan({ publisherId: 'northpoint', rules, current })
  return {
    id: '11111111-1111-4111-8111-111111111111',
    status: 'pending',
    createdBy: 'console',
    approvedBy: null,
    createdAt: '2026-10-01T12:00:00.000Z',
    updatedAt: '2026-10-01T12:00:00.000Z',
    job: null,
    ...computed,
    ...extra,
  }
}
