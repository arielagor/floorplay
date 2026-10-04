import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TOKENS, api, bootApp, resetDatabase, shutdownApp } from './helpers/app.js'
import { auditActions, createRule, seedFloor } from './helpers/fixtures.js'

type Mod<T> = T extends Promise<infer M> ? M : never
let workerMod: Mod<ReturnType<typeof importWorker>>
let mockMod: Mod<ReturnType<typeof importMock>>
let adServerMod: Mod<ReturnType<typeof importAdServer>>
let busMod: Mod<ReturnType<typeof importBus>>
const importWorker = () => import('#services/apply_worker')
const importMock = () => import('#services/ad_server/mock_adapter')
const importAdServer = () => import('#services/ad_server/index')
const importBus = () => import('#services/events/bus')

beforeAll(async () => {
  await bootApp()
  workerMod = await importWorker()
  mockMod = await importMock()
  adServerMod = await importAdServer()
  busMod = await importBus()
})
afterAll(async () => {
  await shutdownApp()
})
beforeEach(async () => {
  await resetDatabase()
  busMod.eventBus.reset()
})
afterEach(() => {
  adServerMod.setAdServer(null)
})

const POLICY = { baseMs: 100, capMs: 1_000, maxAttempts: 4 }

function setup(script: Array<number | null> = []) {
  const adapter = new mockMod.MockAdServerAdapter({ rate: 0, script })
  adServerMod.setAdServer(adapter)
  const sleeps: number[] = []
  const worker = new workerMod.ApplyWorker({
    sleep: async (ms) => {
      sleeps.push(ms)
    },
    random: () => 0.5,
    opPolicy: POLICY,
    jobPolicy: { baseMs: 1_000, capMs: 10_000, maxAttempts: 5 },
  })
  return { adapter, worker, sleeps }
}

/** Two ops: update ctv|US|news|* (+10%) then create ctv|US|sports|*. */
async function queueSafePlan(key = 'worker-key-0001') {
  await seedFloor('ctv|US|news|*', 4_000_000)
  await createRule('ctv|US|news|*', 4_400_000)
  await createRule('ctv|US|sports|*', 6_000_000)
  const plan = (await api('POST', '/plans', { body: { publisherId: 'northpoint' } })).body.data
  const res = await api('POST', `/plans/${plan.id}/apply`, {
    body: {},
    headers: { 'idempotency-key': key },
  })
  expect(res.status).toBe(202)
  return { plan, jobId: res.body.data.id as string }
}

async function floorsNow() {
  const res = await api('GET', '/ad-server/floors?publisherId=northpoint')
  return Object.fromEntries(
    res.body.data.map((f: { segment: Record<string, string>; floorMicros: number }) => [
      Object.values(f.segment).join('|'),
      f.floorMicros,
    ])
  )
}

describe('ApplyWorker', () => {
  it('applies a plan, audits each op, and publishes events', async () => {
    const { worker } = setup()
    const { plan, jobId } = await queueSafePlan()
    expect(await worker.drain()).toBe(1)

    expect(await floorsNow()).toEqual({ 'ctv|US|news|*': 4_400_000, 'ctv|US|sports|*': 6_000_000 })
    const shown = await api('GET', `/plans/${plan.id}`)
    expect(shown.body.data.status).toBe('applied')
    const job = await api('GET', `/jobs/${jobId}`)
    expect(job.body.data).toMatchObject({ status: 'done', attempts: 1 })
    expect(await auditActions()).toEqual(
      expect.arrayContaining(['ad_server.op_applied', 'ad_server.op_applied', 'plan.applied'])
    )
    expect(busMod.eventBus.published.map((e) => e.type)).toEqual(
      expect.arrayContaining(['ad_server.op_applied', 'plan.applied'])
    )
  })

  it('retries 429 (honouring Retry-After) and 503 (jittered backoff), then succeeds', async () => {
    // First op: 429, 503, then success. Second op: success.
    const { worker, sleeps, adapter } = setup([429, 503, null, null])
    const { jobId } = await queueSafePlan()
    await worker.drain()

    // 429 carried Retry-After 50ms; 503 used full jitter: 0.5 * min(1000, 100 * 2^1) = 100.
    expect(sleeps).toEqual([50, 100])
    expect(adapter.calls.map((c) => c.status)).toEqual([429, 503, 200, 200])
    const job = (await api('GET', `/jobs/${jobId}`)).body.data
    expect(job.results['ctv|US|news|*']).toMatchObject({
      outcome: 'applied',
      attempts: 3,
      delaysMs: [50, 100],
    })
  })

  it('does not retry a non-retryable 4xx; the plan ends partially applied', async () => {
    const { worker, adapter } = setup([400, null])
    const { plan } = await queueSafePlan()
    await worker.drain()
    expect(adapter.calls.map((c) => c.status)).toEqual([400, 200])
    expect((await api('GET', `/plans/${plan.id}`)).body.data.status).toBe('partially_applied')
    expect(await auditActions()).toContain('ad_server.op_failed')
  })

  it('gives up on an op after max attempts; the plan fails if nothing applied', async () => {
    const { worker, sleeps } = setup([503, 503, 503, 503, 503, 503, 503, 503])
    const { plan, jobId } = await queueSafePlan()
    await worker.drain()
    expect(sleeps).toHaveLength(6) // 3 waits per op x 2 ops
    expect(sleeps.every((ms) => ms <= POLICY.capMs)).toBe(true)
    expect((await api('GET', `/plans/${plan.id}`)).body.data.status).toBe('failed')
    expect((await api('GET', `/jobs/${jobId}`)).body.data.results['ctv|US|news|*'].attempts).toBe(4)
  })

  it('never lets two workers claim the same job (FOR UPDATE SKIP LOCKED)', async () => {
    const { worker } = setup()
    await queueSafePlan()
    const other = new workerMod.ApplyWorker()
    const [a, b] = await Promise.all([worker.claim(), other.claim()])
    expect([a, b].filter(Boolean)).toHaveLength(1)
  })

  it('checkpoints progress: after a crash it resumes without redoing applied ops', async () => {
    const { worker, adapter } = setup()
    const { jobId } = await queueSafePlan()

    // Crash on the second op with a non-platform error (e.g. a lost DB connection).
    const realSet = adapter.setFloor.bind(adapter)
    let crashed = false
    adapter.setFloor = async (pub, seg, micros) => {
      if (seg.genre === 'sports' && !crashed) {
        crashed = true
        throw new Error('connection terminated unexpectedly')
      }
      return realSet(pub, seg, micros)
    }

    await worker.runOnce()
    let job = (await api('GET', `/jobs/${jobId}`)).body.data
    expect(job).toMatchObject({ status: 'queued', lastError: 'connection terminated unexpectedly' })
    expect(Object.keys(job.results)).toEqual(['ctv|US|news|*'])

    const { default: db } = await import('@adonisjs/lucid/services/db')
    await db
      .from('apply_jobs')
      .where('id', jobId)
      .update({ next_run_at: new Date(0) }) // skip the backoff wait
    await worker.runOnce()
    job = (await api('GET', `/jobs/${jobId}`)).body.data
    expect(job).toMatchObject({ status: 'done', attempts: 2 })
    expect(adapter.calls.filter((c) => c.segmentKey === 'ctv|US|news|*')).toHaveLength(1) // not redone
    expect(await floorsNow()).toEqual({ 'ctv|US|news|*': 4_400_000, 'ctv|US|sports|*': 6_000_000 })
  })

  it('backs off between job attempts and parks the job as dead after max attempts', async () => {
    const { worker, adapter } = setup()
    const { plan, jobId } = await queueSafePlan()
    adapter.listFloors = async () => {
      throw new Error('ad server unreachable')
    }
    const { default: db } = await import('@adonisjs/lucid/services/db')
    for (let i = 0; i < 5; i++) {
      await db
        .from('apply_jobs')
        .where('id', jobId)
        .update({ next_run_at: new Date(0) })
      await worker.runOnce()
    }
    const job = (await api('GET', `/jobs/${jobId}`)).body.data
    expect(job).toMatchObject({ status: 'dead', attempts: 5, lastError: 'ad server unreachable' })
    expect((await api('GET', `/plans/${plan.id}`)).body.data.status).toBe('failed')
    expect(await worker.runOnce()).toBeNull()
  })

  it('schedules the retry in the future with backoff', async () => {
    const { worker, adapter } = setup()
    const { jobId } = await queueSafePlan()
    adapter.listFloors = async () => {
      throw new Error('boom')
    }
    await worker.runOnce()
    const { default: db } = await import('@adonisjs/lucid/services/db')
    const row = await db.from('apply_jobs').where('id', jobId).first()
    expect(row.status).toBe('queued')
    expect(new Date(row.next_run_at).getTime()).toBeGreaterThan(Date.now())
    expect(await worker.runOnce()).toBeNull() // not runnable yet
  })

  it('reclaims a job whose worker died mid-run (stale lock)', async () => {
    const { worker } = setup()
    const { jobId } = await queueSafePlan()
    const { default: db } = await import('@adonisjs/lucid/services/db')
    await db
      .from('apply_jobs')
      .where('id', jobId)
      .update({ status: 'running', locked_at: new Date(Date.now() - 10 * 60_000), attempts: 1 })
    const job = await worker.runOnce()
    expect(job?.status).toBe('done')
  })

  it('refuses to write if the ad server changed between approval and execution', async () => {
    const { worker, adapter } = setup()
    const { plan } = await queueSafePlan()
    await seedFloor('ctv|MX|*|*', 1_000_000, null)
    await worker.drain()
    expect(adapter.calls).toEqual([])
    expect((await api('GET', `/plans/${plan.id}`)).body.data.status).toBe('stale')
  })

  it('applies an approved risky plan end to end', async () => {
    const { worker } = setup()
    await seedFloor('ctv|US|sports|*', 5_000_000)
    await createRule('ctv|US|sports|*', 3_000_000)
    const plan = (await api('POST', '/plans', { body: { publisherId: 'northpoint' } })).body.data
    const res = await api('POST', `/plans/${plan.id}/apply`, {
      token: TOKENS.approver,
      body: { approveRisky: true },
      headers: { 'idempotency-key': 'risky-e2e-00001' },
    })
    expect(res.status).toBe(202)
    await worker.drain()
    expect(await floorsNow()).toEqual({ 'ctv|US|sports|*': 3_000_000 })
  })

  it('deletes only managed floors', async () => {
    const { worker } = setup()
    await seedFloor('ctv|GB|*|*', 3_000_000)
    await seedFloor('ctv|CA|*|*', 2_000_000, null)
    const plan = (await api('POST', '/plans', { body: { publisherId: 'northpoint' } })).body.data
    await api('POST', `/plans/${plan.id}/apply`, {
      token: TOKENS.approver,
      body: { approveRisky: true },
      headers: { 'idempotency-key': 'delete-key-0001' },
    })
    await worker.drain()
    expect(await floorsNow()).toEqual({ 'ctv|CA|*|*': 2_000_000 })
  })
})

describe('ApplyWorker poll loop', () => {
  it('reports a failed poll instead of swallowing it, and keeps polling', async () => {
    const worker = new workerMod.ApplyWorker()
    let calls = 0
    worker.drain = async () => {
      calls++
      throw new Error('connection refused')
    }
    const errors: unknown[] = []
    worker.start(5, (error) => errors.push(error))
    worker.start(5, () => {}) // second start is a no-op, not a second loop
    try {
      await expect.poll(() => errors.length, { timeout: 2_000 }).toBeGreaterThanOrEqual(2)
    } finally {
      worker.stop()
    }
    expect(calls).toBeGreaterThanOrEqual(2)
    expect((errors[0] as Error).message).toBe('connection refused')
  })
})

describe('InMemoryEventBus', () => {
  it('isolates a failing consumer group from the producer and other groups', async () => {
    const bus = new busMod.InMemoryEventBus()
    const seen: string[] = []
    bus.subscribe('t', 'broken', () => {
      throw new Error('consumer bug')
    })
    bus.subscribe('t', 'healthy', (e) => {
      seen.push(e.type)
    })
    await bus.publish('t', 'northpoint', 'thing.happened', {})
    expect(seen).toEqual(['thing.happened'])
    expect(bus.handlerErrors).toHaveLength(1)
  })
})
