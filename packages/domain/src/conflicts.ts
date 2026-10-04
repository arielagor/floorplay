import type { FloorRule } from './rule.js'
import { describeSegment, segmentKey, segmentsOverlap, specificity } from './segment.js'

export type ConflictKind = 'duplicate' | 'ambiguous_overlap'

export interface RuleConflict {
  kind: ConflictKind
  ruleIds: [string, string]
  message: string
}

/**
 * Finds active rules that cannot both be honoured as written.
 *
 * - duplicate: two active rules for the exact same segment. The planner would
 *   have to pick one silently, so this blocks a plan.
 * - ambiguous_overlap: two active rules of equal specificity that overlap on
 *   some request (ctv/US/any-genre vs ctv/any-geo/sports). The ad server's
 *   tie-break decides which floor wins, which is not operator intent. Also
 *   blocks a plan until one rule is made more specific.
 *
 * Overlap at different specificity is normal (a specific rule refines a broad
 * one) and is not reported.
 */
export function findConflicts(rules: readonly FloorRule[]): RuleConflict[] {
  const active = rules
    .filter((r) => r.status === 'active')
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
  const conflicts: RuleConflict[] = []

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i]!
      const b = active[j]!
      if (a.publisherId !== b.publisherId) continue

      if (segmentKey(a.segment) === segmentKey(b.segment)) {
        conflicts.push({
          kind: 'duplicate',
          ruleIds: [a.id, b.id],
          message: `Two active rules target ${describeSegment(a.segment)}.`,
        })
      } else if (
        specificity(a.segment) === specificity(b.segment) &&
        segmentsOverlap(a.segment, b.segment)
      ) {
        conflicts.push({
          kind: 'ambiguous_overlap',
          ruleIds: [a.id, b.id],
          message: `${describeSegment(a.segment)} and ${describeSegment(b.segment)} overlap at equal specificity; make one more specific.`,
        })
      }
    }
  }
  return conflicts
}
