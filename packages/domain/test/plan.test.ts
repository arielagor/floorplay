import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GUARDRAILS,
  computePlan,
  findConflicts,
  fingerprintFloors,
  type Guardrails,
} from '../src/index.js'
import { floor, rule } from './fixtures.js'

describe('computePlan', () => {
  it('creates, updates and deletes managed floors, with a reason on each op', () => {
    const rules = [
      rule('ctv|US|sports|*', 6_000_000, { note: 'NFL season' }),
      rule('ctv|US|news|*', 4_000_000),
    ]
    const current = [
      floor('ctv|US|news|*', 4_500_000),
      floor('ctv|GB|*|*', 3_000_000),
    ]
    const plan = computePlan({ publisherId: 'northpoint', rules, current })

    expect(plan.ops.map((o) => [o.kind, o.segmentKey])).toEqual([
      ['delete', 'ctv|GB|*|*'],
      ['update', 'ctv|US|news|*'],
      ['create', 'ctv|US|sports|*'],
    ])
    const create = plan.ops.find((o) => o.kind === 'create')!
    expect(create.reason).toContain('$6.00')
    expect(create.reason).toContain('NFL season')
    const update = plan.ops.find((o) => o.kind === 'update')!
    expect(update.changePct).toBe(-11.1)
    expect(update.requiresApproval).toBe(false)
    expect(plan.summary).toEqual({ creates: 1, updates: 1, deletes: 1, needsApproval: 1, skipped: 0 })
    expect(plan.blocked).toBe(false)
  })

  it('never touches a floor a human set by hand', () => {
    const rules = [rule('ctv|US|sports|*', 6_000_000)]
    const current = [floor('ctv|US|sports|*', 9_000_000, null), floor('ctv|CA|*|*', 2_000_000, 'manual')]
    const plan = computePlan({ publisherId: 'northpoint', rules, current })
    expect(plan.ops).toEqual([])
    expect(plan.skipped).toHaveLength(1)
    expect(plan.skipped[0]!.reason).toMatch(/set by hand/)
  })

  it('emits nothing when desired equals observed', () => {
    const plan = computePlan({
      publisherId: 'northpoint',
      rules: [rule('ctv|US|sports|*', 6_000_000)],
      current: [floor('ctv|US|sports|*', 6_000_000)],
    })
    expect(plan.ops).toEqual([])
  })

  it('requires approval to lower a floor more than the guardrail', () => {
    const plan = computePlan({
      publisherId: 'northpoint',
      rules: [rule('ctv|US|sports|*', 3_500_000)],
      current: [floor('ctv|US|sports|*', 5_000_000)],
    })
    const op = plan.ops[0]!
    expect(op.changePct).toBe(-30)
    expect(op.requiresApproval).toBe(true)
    expect(op.approvalReasons[0]).toMatch(/30%.*20%/)
  })

  it('treats exactly the threshold as allowed', () => {
    const plan = computePlan({
      publisherId: 'northpoint',
      rules: [rule('ctv|US|sports|*', 4_000_000)],
      current: [floor('ctv|US|sports|*', 5_000_000)],
    })
    expect(plan.ops[0]!.changePct).toBe(-20)
    expect(plan.ops[0]!.requiresApproval).toBe(false)
  })

  it('requires approval for a large increase (fill risk)', () => {
    const plan = computePlan({
      publisherId: 'northpoint',
      rules: [rule('ctv|US|sports|*', 12_000_000)],
      current: [floor('ctv|US|sports|*', 5_000_000)],
    })
    expect(plan.ops[0]!.requiresApproval).toBe(true)
    expect(plan.ops[0]!.approvalReasons[0]).toMatch(/Raises/)
  })

  it('removes the floor of a paused rule and says why', () => {
    const plan = computePlan({
      publisherId: 'northpoint',
      rules: [rule('ctv|US|sports|*', 5_000_000, { status: 'paused' })],
      current: [floor('ctv|US|sports|*', 5_000_000)],
    })
    expect(plan.ops[0]!.kind).toBe('delete')
    expect(plan.ops[0]!.reason).toMatch(/paused/)
  })

  it('honours custom guardrails, including deletes without approval', () => {
    const g: Guardrails = { ...DEFAULT_GUARDRAILS, maxDecreasePct: 50, requireApprovalForDeletes: false }
    const plan = computePlan({
      publisherId: 'northpoint',
      rules: [rule('ctv|US|sports|*', 3_000_000)],
      current: [floor('ctv|US|sports|*', 5_000_000), floor('ctv|GB|*|*', 1_000_000)],
      guardrails: g,
    })
    expect(plan.ops.every((o) => !o.requiresApproval)).toBe(true)
  })

  it('blocks a plan over the blast-radius limit', () => {
    const rules = Array.from({ length: 6 }, (_, i) => rule(`ctv|US|g${i}|*`, 5_000_000))
    const plan = computePlan({
      publisherId: 'northpoint',
      rules,
      current: [],
      guardrails: { ...DEFAULT_GUARDRAILS, maxOpsPerPlan: 5 },
    })
    expect(plan.blocked).toBe(true)
    expect(plan.blockReasons[0]).toMatch(/6 changes exceed the 5-change limit/)
  })

  it('blocks a plan while rules conflict', () => {
    const plan = computePlan({
      publisherId: 'northpoint',
      rules: [rule('ctv|US|sports|*', 5_000_000), rule('ctv|US|sports|*', 6_000_000)],
      current: [],
    })
    expect(plan.blocked).toBe(true)
    expect(plan.conflicts[0]!.kind).toBe('duplicate')
  })

  it('ignores other publishers rules', () => {
    const plan = computePlan({
      publisherId: 'northpoint',
      rules: [rule('ctv|US|sports|*', 5_000_000, { publisherId: 'other' })],
      current: [],
    })
    expect(plan.ops).toEqual([])
  })

  it('is deterministic regardless of input order', () => {
    const rules = [rule('ctv|US|a|*', 1_000_000), rule('ctv|US|b|*', 2_000_000), rule('ctv|US|c|*', 3_000_000)]
    const a = computePlan({ publisherId: 'northpoint', rules, current: [] })
    const b = computePlan({ publisherId: 'northpoint', rules: [...rules].reverse(), current: [] })
    expect(a.ops).toEqual(b.ops)
  })
})

describe('findConflicts', () => {
  it('flags equal-specificity overlap but not refinement', () => {
    const broad = rule('ctv|US|*|*', 4_000_000)
    const sameLevel = rule('ctv|*|sports|*', 5_000_000)
    const refined = rule('ctv|US|sports|*', 6_000_000)
    const conflicts = findConflicts([broad, sameLevel, refined])
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]!.kind).toBe('ambiguous_overlap')
  })

  it('ignores paused rules and rules of different publishers', () => {
    expect(
      findConflicts([
        rule('ctv|US|*|*', 1_000_000),
        rule('ctv|US|*|*', 2_000_000, { status: 'paused' }),
        rule('ctv|US|*|*', 3_000_000, { publisherId: 'other' }),
      ]),
    ).toEqual([])
  })
})

describe('fingerprintFloors', () => {
  it('is order-independent and sensitive to any change', () => {
    const a = [floor('ctv|US|*|*', 1_000_000), floor('ctv|GB|*|*', 2_000_000)]
    const fp = fingerprintFloors(a)
    expect(fp).toMatch(/^[0-9a-f]{16}$/)
    expect(fingerprintFloors([...a].reverse())).toBe(fp)
    expect(fingerprintFloors([floor('ctv|US|*|*', 1_000_001), a[1]!])).not.toBe(fp)
    expect(fingerprintFloors([floor('ctv|US|*|*', 1_000_000, null), a[1]!])).not.toBe(fp)
    expect(fingerprintFloors([])).not.toBe(fp)
  })
})
