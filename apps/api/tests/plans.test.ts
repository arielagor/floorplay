import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TOKENS, api, bootApp, resetDatabase, shutdownApp } from './helpers/app.js'
import { auditActions, createRule, seedFloor } from './helpers/fixtures.js'

beforeAll(async () => {
  await bootApp()
})
afterAll(async () => {
  await shutdownApp()
})
beforeEach(async () => {
  await resetDatabase()
})

async function makePlan(token: string = TOKENS.console) {
  const res = await api('POST', '/plans', { token, body: { publisherId: 'northpoint' } })
  if (res.status !== 201) throw new Error(`plan failed: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body.data
}

function apply(
  planId: string,
  key: string,
  body: Record<string, unknown> = {},
  token: string = TOKENS.console
) {
  return api('POST', `/plans/${planId}/apply`, { token, body, headers: { 'idempotency-key': key } })
}

/** A plan with one safe create and one safe update. */
async function safeScenario() {
  await seedFloor('ctv|US|news|*', 4_000_000)
  await createRule('ctv|US|news|*', 4_400_000) // +10%
  await createRule('ctv|US|sports|*', 6_000_000) // create
  return makePlan()
}

/** A plan with one update that lowers a floor 40%, past the 20% guardrail. */
async function riskyScenario() {
  await seedFloor('ctv|US|sports|*', 5_000_000)
  await createRule('ctv|US|sports|*', 3_000_000)
  return makePlan()
}

describe('POST /plans (preview)', () => {
  it('diffs rules against the ad server with a reason per op, and changes nothing', async () => {
    await seedFloor('ctv|US|news|*', 4_000_000)
    await seedFloor('ctv|CA|*|*', 2_000_000, null) // set by hand: must be left alone
    await seedFloor('ctv|GB|*|*', 3_000_000) // managed, no rule: delete
    await createRule('ctv|US|news|*', 4_400_000)
    await createRule('ctv|US|sports|*', 6_000_000, { note: 'NFL season' })
    await createRule('ctv|CA|*|*', 2_500_000)

    const plan = await makePlan()
    expect(plan.status).toBe('pending')
    expect(
      plan.ops.map((o: { kind: string; segmentKey: string }) => `${o.kind} ${o.segmentKey}`)
    ).toEqual(['delete ctv|GB|*|*', 'update ctv|US|news|*', 'create ctv|US|sports|*'])
    expect(plan.ops[2].reason).toContain('NFL season')
    expect(plan.skipped).toHaveLength(1)
    expect(plan.skipped[0].reason).toMatch(/set by hand/)
    expect(plan.summary).toEqual({
      creates: 1,
      updates: 1,
      deletes: 1,
      needsApproval: 1,
      skipped: 1,
    })

    const floors = await api('GET', '/ad-server/floors?publisherId=northpoint')
    expect(floors.body.data).toHaveLength(3) // preview wrote nothing
    expect(await auditActions()).toContain('plan.created')
  })

  it('stores a blocked plan when rules conflict and refuses to apply it', async () => {
    await createRule('ctv|US|*|*', 4_000_000)
    await createRule('ctv|*|sports|*', 5_000_000) // equal specificity, overlapping
    const plan = await makePlan()
    expect(plan.blocked).toBe(true)
    expect(plan.conflicts[0].kind).toBe('ambiguous_overlap')
    const res = await apply(plan.id, 'key-blocked-0001')
    expect(res.status).toBe(409)
    expect(res.body.errors[0].code).toBe('E_PLAN_BLOCKED')
  })

  it('lists plans newest first and shows one with its job', async () => {
    const plan = await safeScenario()
    const list = await api('GET', '/plans?publisherId=northpoint')
    expect(list.body.data[0].id).toBe(plan.id)
    const one = await api('GET', `/plans/${plan.id}`)
    expect(one.body.data.job).toBeNull()
  })
})

describe('POST /plans/:id/apply', () => {
  it('400s without an Idempotency-Key', async () => {
    const plan = await safeScenario()
    const res = await api('POST', `/plans/${plan.id}/apply`, { body: {} })
    expect(res.status).toBe(400)
    expect(res.body.errors[0].code).toBe('E_IDEMPOTENCY_KEY')
  })

  it('queues a job (202) and replays the same job for the same key', async () => {
    const plan = await safeScenario()
    const first = await apply(plan.id, 'key-safe-000001')
    expect(first.status).toBe(202)
    expect(first.headers.get('location')).toBe(`/jobs/${first.body.data.id}`)
    expect(first.body.data.status).toBe('queued')

    const again = await apply(plan.id, 'key-safe-000001')
    expect(again.status).toBe(202)
    expect(again.headers.get('idempotent-replayed')).toBe('true')
    expect(again.body.data.id).toBe(first.body.data.id)

    const shown = await api('GET', `/plans/${plan.id}`)
    expect(shown.body.data.status).toBe('applying')
    expect(shown.body.data.job.id).toBe(first.body.data.id)
  })

  it('collapses concurrent duplicate requests into one job', async () => {
    const plan = await safeScenario()
    const results = await Promise.all(
      Array.from({ length: 6 }, () => apply(plan.id, 'key-race-000001'))
    )
    expect(results.map((r) => `${r.status} ${r.body.errors?.[0]?.code ?? ''}`.trim())).toEqual(
      Array.from({ length: 6 }, () => '202')
    )
    expect(new Set(results.map((r) => r.body.data.id)).size).toBe(1)
    const { default: db } = await import('@adonisjs/lucid/services/db')
    const [{ count }] = await db.from('apply_jobs').count('* as count')
    expect(Number(count)).toBe(1)
  })

  it('422s a reused key with a different request body', async () => {
    const plan = await riskyScenario()
    await apply(plan.id, 'key-mismatch-01', { approveRisky: true }, TOKENS.approver)
    const res = await apply(plan.id, 'key-mismatch-01', { approveRisky: false }, TOKENS.approver)
    expect(res.status).toBe(422)
    expect(res.body.errors[0].code).toBe('E_IDEMPOTENCY_MISMATCH')
  })

  it('409s a second apply of the same plan under a new key', async () => {
    const plan = await safeScenario()
    await apply(plan.id, 'key-first-000001')
    const res = await apply(plan.id, 'key-second-00001')
    expect(res.status).toBe(409)
    expect(res.body.errors[0].code).toBe('E_PLAN_NOT_PENDING')
  })

  it('scopes keys per caller: another caller reusing a key gets its own outcome', async () => {
    const plan = await safeScenario()
    await apply(plan.id, 'shared-key-0001')
    const res = await apply(plan.id, 'shared-key-0001', {}, TOKENS.approver)
    expect(res.status).toBe(409) // not a replay of the console's job
  })

  describe('guardrails keep operator intent in control', () => {
    it('422s a risky plan unless approval is explicit', async () => {
      const plan = await riskyScenario()
      expect(plan.ops[0].requiresApproval).toBe(true)
      const res = await apply(plan.id, 'key-risky-00001', {}, TOKENS.approver)
      expect(res.status).toBe(422)
      expect(res.body.errors[0].code).toBe('E_APPROVAL_REQUIRED')
    })

    it('403s approval from a token without plans:approve (the web console)', async () => {
      const plan = await riskyScenario()
      const res = await apply(plan.id, 'key-risky-00002', { approveRisky: true }, TOKENS.console)
      expect(res.status).toBe(403)
      expect(res.body.errors[0].message).toMatch(/plans:approve/)
    })

    it('accepts approval from the approver and records who approved', async () => {
      const plan = await riskyScenario()
      const res = await apply(plan.id, 'key-risky-00003', { approveRisky: true }, TOKENS.approver)
      expect(res.status).toBe(202)
      const shown = await api('GET', `/plans/${plan.id}`)
      expect(shown.body.data.approvedBy).toBe('approver')
      const audit = await api('GET', '/audit?publisherId=northpoint')
      const requested = audit.body.data.find(
        (e: { action: string }) => e.action === 'plan.apply_requested'
      )
      expect(requested.detail.approvedRiskyOps).toEqual(['ctv|US|sports|*'])
    })
  })

  it('409s and marks the plan stale when the ad server changed after planning', async () => {
    const plan = await safeScenario()
    await seedFloor('ctv|MX|*|*', 1_000_000, null) // someone edits the ad server by hand
    const res = await apply(plan.id, 'key-stale-00001')
    expect(res.status).toBe(409)
    expect(res.body.errors[0].code).toBe('E_PLAN_STALE')
    const shown = await api('GET', `/plans/${plan.id}`)
    expect(shown.body.data.status).toBe('stale')
    expect(await auditActions()).toContain('plan.stale')
  })

  it('404s another publisher applying this plan', async () => {
    const plan = await safeScenario()
    const res = await apply(plan.id, 'key-other-00001', {}, TOKENS.otherPublisher)
    expect(res.status).toBe(404)
  })
})
