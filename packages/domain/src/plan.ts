import { findConflicts, type RuleConflict } from './conflicts.js'
import { fingerprintFloors } from './fingerprint.js'
import { formatCpm, percentChange } from './money.js'
import type { FloorRule } from './rule.js'
import { describeSegment, segmentKey, type Segment } from './segment.js'

/**
 * Label this service writes on every floor it creates. The planner only ever
 * updates or deletes floors carrying it, so a floor a human set by hand in the
 * ad server is never touched.
 */
export const MANAGED_BY = 'floorplay'

/** One floor as it currently exists on the ad server / SSP. */
export interface AdServerFloor {
  segment: Segment
  floorMicros: number
  /** MANAGED_BY when this service wrote it; null or another value for manual floors. */
  managedBy: string | null
}

export type OpKind = 'create' | 'update' | 'delete'

/** One ad-server change, with the reason a human can read in the plan preview and audit log. */
export interface PlanOp {
  kind: OpKind
  segmentKey: string
  segment: Segment
  fromMicros: number | null
  toMicros: number | null
  /** Percent change, one decimal. null for creates and deletes. */
  changePct: number | null
  ruleId: string | null
  reason: string
  requiresApproval: boolean
  approvalReasons: string[]
}

export interface PlanSkip {
  segmentKey: string
  ruleId: string
  reason: string
}

/**
 * Guardrails keep operator intent in control: the system may move floors
 * inside these bounds on its own, and anything outside them waits for a
 * person with the approve scope.
 */
export interface Guardrails {
  /** Lowering a floor by more than this percent needs human approval. */
  maxDecreasePct: number
  /** Raising a floor by more than this percent needs human approval (fill risk). */
  maxIncreasePct: number
  /** A plan with more ops than this is blocked outright (blast radius). */
  maxOpsPerPlan: number
  /** Removing a managed floor drops it to nothing, so it needs approval. */
  requireApprovalForDeletes: boolean
}

export const DEFAULT_GUARDRAILS: Guardrails = {
  maxDecreasePct: 20,
  maxIncreasePct: 100,
  maxOpsPerPlan: 50,
  requireApprovalForDeletes: true,
}

export interface PlanSummary {
  creates: number
  updates: number
  deletes: number
  needsApproval: number
  skipped: number
}

export interface ComputedPlan {
  publisherId: string
  ops: PlanOp[]
  skipped: PlanSkip[]
  conflicts: RuleConflict[]
  blocked: boolean
  blockReasons: string[]
  /** Fingerprint of the ad-server state this plan was computed against. */
  baseFingerprint: string
  summary: PlanSummary
}

export interface PlanInput {
  publisherId: string
  rules: readonly FloorRule[]
  current: readonly AdServerFloor[]
  guardrails?: Guardrails
}

/**
 * Diffs operator rules (desired state) against the ad server (observed state).
 * Pure and deterministic: same input, same ops in the same order.
 */
export function computePlan(input: PlanInput): ComputedPlan {
  const guardrails = input.guardrails ?? DEFAULT_GUARDRAILS
  const rules = input.rules.filter((r) => r.publisherId === input.publisherId)
  const conflicts = findConflicts(rules)

  const currentByKey = new Map<string, AdServerFloor>()
  for (const floor of input.current) currentByKey.set(segmentKey(floor.segment), floor)

  const desiredByKey = new Map<string, FloorRule>()
  const pausedKeys = new Set<string>()
  for (const rule of rules) {
    const key = segmentKey(rule.segment)
    if (rule.status === 'active') desiredByKey.set(key, rule)
    else pausedKeys.add(key)
  }

  const ops: PlanOp[] = []
  const skipped: PlanSkip[] = []

  for (const [key, rule] of desiredByKey) {
    const existing = currentByKey.get(key)
    const where = describeSegment(rule.segment)
    const why = rule.note ? ` Operator note: "${rule.note}".` : ''

    if (!existing) {
      ops.push(
        withApproval(
          {
            kind: 'create',
            segmentKey: key,
            segment: rule.segment,
            fromMicros: null,
            toMicros: rule.floorMicros,
            changePct: null,
            ruleId: rule.id,
            reason: `Rule ${rule.id} sets ${formatCpm(rule.floorMicros)} on ${where}; the ad server has no floor there.${why}`,
          },
          guardrails,
        ),
      )
      continue
    }

    if (existing.managedBy !== MANAGED_BY) {
      skipped.push({
        segmentKey: key,
        ruleId: rule.id,
        reason: `The floor on ${where} (${formatCpm(existing.floorMicros)}) was set by hand on the ad server, so it is left alone. Adopt it on the ad server before this rule can manage it.`,
      })
      continue
    }

    if (existing.floorMicros === rule.floorMicros) continue

    const changePct = percentChange(existing.floorMicros, rule.floorMicros)
    ops.push(
      withApproval(
        {
          kind: 'update',
          segmentKey: key,
          segment: rule.segment,
          fromMicros: existing.floorMicros,
          toMicros: rule.floorMicros,
          changePct,
          ruleId: rule.id,
          reason: `Rule ${rule.id} moves ${where} from ${formatCpm(existing.floorMicros)} to ${formatCpm(rule.floorMicros)} (${changePct > 0 ? '+' : ''}${changePct}%).${why}`,
        },
        guardrails,
      ),
    )
  }

  for (const [key, floor] of currentByKey) {
    if (desiredByKey.has(key) || floor.managedBy !== MANAGED_BY) continue
    const where = describeSegment(floor.segment)
    const cause = pausedKeys.has(key) ? 'its rule is paused' : 'no active rule targets it any more'
    ops.push(
      withApproval(
        {
          kind: 'delete',
          segmentKey: key,
          segment: floor.segment,
          fromMicros: floor.floorMicros,
          toMicros: null,
          changePct: null,
          ruleId: null,
          reason: `Remove the managed ${formatCpm(floor.floorMicros)} floor on ${where}: ${cause}.`,
        },
        guardrails,
      ),
    )
  }

  ops.sort((a, b) => a.segmentKey.localeCompare(b.segmentKey) || a.kind.localeCompare(b.kind))
  skipped.sort((a, b) => a.segmentKey.localeCompare(b.segmentKey))

  const blockReasons: string[] = []
  if (conflicts.length > 0) {
    blockReasons.push(`${conflicts.length} rule conflict(s) must be resolved first.`)
  }
  if (ops.length > guardrails.maxOpsPerPlan) {
    blockReasons.push(
      `${ops.length} changes exceed the ${guardrails.maxOpsPerPlan}-change limit for one plan. Split the change set.`,
    )
  }

  return {
    publisherId: input.publisherId,
    ops,
    skipped,
    conflicts,
    blocked: blockReasons.length > 0,
    blockReasons,
    baseFingerprint: fingerprintFloors(input.current),
    summary: {
      creates: ops.filter((o) => o.kind === 'create').length,
      updates: ops.filter((o) => o.kind === 'update').length,
      deletes: ops.filter((o) => o.kind === 'delete').length,
      needsApproval: ops.filter((o) => o.requiresApproval).length,
      skipped: skipped.length,
    },
  }
}

type DraftOp = Omit<PlanOp, 'requiresApproval' | 'approvalReasons'>

/** Applies the guardrails to one op. Exported so the API can re-check at apply time. */
export function withApproval(op: DraftOp, g: Guardrails): PlanOp {
  const reasons: string[] = []
  if (op.kind === 'update' && op.changePct !== null) {
    if (op.changePct < 0 && -op.changePct > g.maxDecreasePct) {
      reasons.push(`Lowers the floor ${-op.changePct}%, more than the ${g.maxDecreasePct}% allowed without approval.`)
    }
    if (op.changePct > g.maxIncreasePct) {
      reasons.push(`Raises the floor ${op.changePct}%, more than the ${g.maxIncreasePct}% allowed without approval.`)
    }
  }
  if (op.kind === 'delete' && g.requireApprovalForDeletes) {
    reasons.push('Removing a floor lowers it to nothing.')
  }
  return { ...op, requiresApproval: reasons.length > 0, approvalReasons: reasons }
}
