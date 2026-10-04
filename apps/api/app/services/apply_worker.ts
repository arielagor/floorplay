import ApplyJob, { type OpResult } from '#models/apply_job'
import Plan, { type PlanStatus } from '#models/plan'
import { AdServerError, type AdServerAdapter } from '#services/ad_server/adapter'
import { adServer } from '#services/ad_server/index'
import { audit } from '#services/audit'
import { TOPICS, eventBus, type EventProducer } from '#services/events/bus'
import db from '@adonisjs/lucid/services/db'
import {
  DEFAULT_BACKOFF,
  backoffDelayMs,
  describeSegment,
  fingerprintFloors,
  formatCpm,
  isRetryableStatus,
  nextDelayMs,
  summarizeOutcomes,
  type BackoffPolicy,
  type PlanOp,
} from '@floorplay/domain'
import { DateTime } from 'luxon'

export interface WorkerOptions {
  adapter?: () => AdServerAdapter
  /** Injected so tests run instantly and can assert on the delays chosen. */
  sleep?: (ms: number) => Promise<void>
  random?: () => number
  /** Retry policy for one ad-server call. */
  opPolicy?: BackoffPolicy
  /** Backoff between whole-job attempts after an unexpected error. */
  jobPolicy?: BackoffPolicy
  events?: EventProducer
  /** A running job whose lock is older than this is presumed crashed and reclaimed. */
  lockTimeoutSeconds?: number
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function describeOp(op: PlanOp): string {
  const where = describeSegment(op.segment)
  if (op.kind === 'delete') return `removed ${formatCpm(op.fromMicros ?? 0)} floor on ${where}`
  if (op.kind === 'create') return `set ${formatCpm(op.toMicros ?? 0)} floor on ${where}`
  return `moved ${where} ${formatCpm(op.fromMicros ?? 0)} -> ${formatCpm(op.toMicros ?? 0)}`
}

/**
 * Background worker that applies queued plans to the ad server.
 *
 * Reliability properties, each covered by a test:
 * - claims with FOR UPDATE SKIP LOCKED, so N workers never apply one job twice;
 * - retries each ad-server call on 429/5xx with capped, fully-jittered
 *   exponential backoff, honouring Retry-After;
 * - checkpoints per-op results, so a crashed job resumes without redoing
 *   applied ops (and ops are idempotent on the platform anyway);
 * - re-checks the ad-server fingerprint before the first write, so a plan
 *   computed against old state is never applied;
 * - retries a job that hit an unexpected error with backoff, then parks it as
 *   dead after max attempts instead of looping forever.
 */
export class ApplyWorker {
  #adapter: () => AdServerAdapter
  #sleep: (ms: number) => Promise<void>
  #random: () => number
  #opPolicy: BackoffPolicy
  #jobPolicy: BackoffPolicy
  #events: EventProducer
  #lockTimeoutSeconds: number
  #timer: NodeJS.Timeout | null = null
  #running = false

  constructor(opts: WorkerOptions = {}) {
    this.#adapter = opts.adapter ?? adServer
    this.#sleep = opts.sleep ?? realSleep
    this.#random = opts.random ?? Math.random
    this.#opPolicy = opts.opPolicy ?? DEFAULT_BACKOFF
    this.#jobPolicy = opts.jobPolicy ?? { baseMs: 1_000, capMs: 60_000, maxAttempts: 5 }
    this.#events = opts.events ?? eventBus
    this.#lockTimeoutSeconds = opts.lockTimeoutSeconds ?? 300
  }

  /** Claims and processes at most one job. Returns it, or null if the queue is empty. */
  async runOnce(): Promise<ApplyJob | null> {
    const job = await this.claim()
    if (!job) return null
    try {
      await this.#process(job)
    } catch (error) {
      await this.#failAttempt(job, error)
    }
    await job.refresh()
    return job
  }

  /** Drains every runnable job. Used by tests and by the polling loop. */
  async drain(): Promise<number> {
    let n = 0
    while (await this.runOnce()) n++
    return n
  }

  async claim(): Promise<ApplyJob | null> {
    const result = await db.rawQuery(
      `UPDATE apply_jobs
          SET status = 'running', locked_at = now(), attempts = attempts + 1, updated_at = now()
        WHERE id = (
          SELECT id FROM apply_jobs
           WHERE (status = 'queued' AND next_run_at <= now())
              OR (status = 'running' AND locked_at < now() - make_interval(secs => ?))
           ORDER BY next_run_at
           FOR UPDATE SKIP LOCKED
           LIMIT 1)
        RETURNING id`,
      [this.#lockTimeoutSeconds]
    )
    const id: string | undefined = result.rows[0]?.id
    return id ? ApplyJob.findOrFail(id) : null
  }

  /**
   * Polls the queue. A failed poll (database down, say) is reported through
   * `onError` and retried on the next tick; it never stops the loop and is
   * never silently dropped.
   */
  start(pollMs: number, onError: (error: unknown) => void) {
    if (this.#timer) return
    this.#timer = setInterval(() => {
      if (this.#running) return
      this.#running = true
      this.drain()
        .catch(onError)
        .finally(() => {
          this.#running = false
        })
    }, pollMs)
  }

  stop() {
    if (this.#timer) clearInterval(this.#timer)
    this.#timer = null
  }

  async #process(job: ApplyJob) {
    const plan = await Plan.findOrFail(job.planId)
    const adapter = this.#adapter()

    // Only before the first write: once we have applied ops, the state has
    // legitimately moved away from the base fingerprint.
    if (Object.keys(job.results).length === 0) {
      const live = fingerprintFloors(await adapter.listFloors(plan.publisherId))
      if (live !== plan.baseFingerprint) {
        await this.#finish(job, plan, 'stale', 'ad server changed after the plan was approved')
        return
      }
    }

    for (const op of plan.ops) {
      if (job.results[op.segmentKey]?.outcome === 'applied') continue
      const result = await this.#applyOp(adapter, plan.publisherId, op)
      job.results = { ...job.results, [op.segmentKey]: result }
      await job.save() // checkpoint
    }

    const outcomes = plan.ops.map((op) => job.results[op.segmentKey]?.outcome ?? 'failed')
    await this.#finish(job, plan, summarizeOutcomes(outcomes), null)
  }

  async #applyOp(adapter: AdServerAdapter, publisherId: string, op: PlanOp): Promise<OpResult> {
    const delaysMs: number[] = []
    let lastStatus: number | null = null
    for (let attempt = 1; attempt <= this.#opPolicy.maxAttempts; attempt++) {
      try {
        if (op.kind === 'delete') await adapter.deleteFloor(publisherId, op.segment)
        else await adapter.setFloor(publisherId, op.segment, op.toMicros!)
        return { outcome: 'applied', attempts: attempt, lastStatus: 200, error: null, delaysMs }
      } catch (error) {
        if (!(error instanceof AdServerError)) throw error
        lastStatus = error.status
        if (!isRetryableStatus(error.status) || attempt === this.#opPolicy.maxAttempts) {
          return {
            outcome: 'failed',
            attempts: attempt,
            lastStatus,
            error: error.message,
            delaysMs,
          }
        }
        const delay = nextDelayMs(attempt, error.retryAfterMs, this.#opPolicy, this.#random)
        delaysMs.push(delay)
        await this.#sleep(delay)
      }
    }
    /* c8 ignore next */
    return {
      outcome: 'failed',
      attempts: this.#opPolicy.maxAttempts,
      lastStatus,
      error: 'exhausted',
      delaysMs,
    }
  }

  async #finish(job: ApplyJob, plan: Plan, status: PlanStatus, error: string | null) {
    await db.transaction(async (trx) => {
      job.useTransaction(trx)
      plan.useTransaction(trx)
      job.status = 'done'
      job.lockedAt = null
      job.lastError = error
      await job.save()
      plan.status = status
      await plan.save()

      for (const op of plan.ops) {
        const r = job.results[op.segmentKey]
        if (!r) continue
        await audit(trx, {
          publisherId: plan.publisherId,
          actor: `worker (for ${job.principal})`,
          action: r.outcome === 'applied' ? 'ad_server.op_applied' : 'ad_server.op_failed',
          entityType: 'ad_server_floor',
          entityId: op.segmentKey,
          summary:
            r.outcome === 'applied'
              ? `${describeOp(op)} after ${r.attempts} attempt(s)`
              : `FAILED to apply: ${describeOp(op)} (${r.error}, ${r.attempts} attempt(s))`,
          detail: { planId: plan.id, jobId: job.id, op, result: r },
        })
      }
      await audit(trx, {
        publisherId: plan.publisherId,
        actor: `worker (for ${job.principal})`,
        action: `plan.${status}`,
        entityType: 'plan',
        entityId: plan.id,
        summary: error ? `Plan ${status}: ${error}` : `Plan ${status.replace('_', ' ')}`,
        detail: { jobId: job.id },
      })
    })

    for (const op of plan.ops) {
      const r = job.results[op.segmentKey]
      if (r)
        await this.#events.publish(TOPICS.adServer, plan.publisherId, `ad_server.op_${r.outcome}`, {
          planId: plan.id,
          op,
          result: r,
        })
    }
    await this.#events.publish(TOPICS.plans, plan.publisherId, `plan.${status}`, {
      planId: plan.id,
      jobId: job.id,
    })
  }

  async #failAttempt(job: ApplyJob, error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    await job.refresh()
    if (job.attempts >= job.maxAttempts) {
      const plan = await Plan.findOrFail(job.planId)
      await db.transaction(async (trx) => {
        job.useTransaction(trx)
        plan.useTransaction(trx)
        job.merge({ status: 'dead', lockedAt: null, lastError: message })
        await job.save()
        plan.status = 'failed'
        await plan.save()
        await audit(trx, {
          publisherId: plan.publisherId,
          actor: `worker (for ${job.principal})`,
          action: 'plan.failed',
          entityType: 'plan',
          entityId: plan.id,
          summary: `Apply job gave up after ${job.attempts} attempts: ${message}`,
          detail: { jobId: job.id },
        })
      })
      return
    }
    const delay = backoffDelayMs(job.attempts, this.#jobPolicy, this.#random)
    job.merge({
      status: 'queued',
      lockedAt: null,
      lastError: message,
      nextRunAt: DateTime.now().plus({ milliseconds: delay }),
    })
    await job.save()
  }
}
