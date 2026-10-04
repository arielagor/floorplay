import { ApiError } from '#exceptions/api_error'
import ApplyJob from '#models/apply_job'
import FloorRule from '#models/floor_rule'
import Plan from '#models/plan'
import { adServer } from '#services/ad_server/index'
import { audit } from '#services/audit'
import { TOPICS, eventBus } from '#services/events/bus'
import db from '@adonisjs/lucid/services/db'
import { computePlan, fingerprintFloors, type PlanSummary } from '@floorplay/domain'
import { DateTime } from 'luxon'
import { createHash } from 'node:crypto'

export interface ApplyRequest {
  principal: string
  canApprove: boolean
  planId: string
  idempotencyKey: string
  approveRisky: boolean
}

export interface ApplyResult {
  job: ApplyJob
  replayed: boolean
}

function describeSummary(s: PlanSummary): string {
  return `${s.creates} create, ${s.updates} update, ${s.deletes} delete; ${s.needsApproval} need approval; ${s.skipped} skipped`
}

function requestHash(planId: string, approveRisky: boolean): string {
  return createHash('sha256').update(JSON.stringify({ planId, approveRisky })).digest('hex')
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string })?.code === '23505'
}

export class PlanService {
  /** Computes the diff between the publisher's rules and the ad server, and stores it for review. */
  async create(actor: string, publisherId: string): Promise<Plan> {
    const rows = await FloorRule.query().where('publisher_id', publisherId)
    const rules = rows.map((r) => r.toDomain())
    const current = await adServer().listFloors(publisherId)
    const computed = computePlan({ publisherId, rules, current })

    const plan = await db.transaction(async (trx) => {
      const p = new Plan()
      p.useTransaction(trx)
      p.merge({
        publisherId,
        status: 'pending',
        ops: computed.ops,
        skipped: computed.skipped,
        conflicts: computed.conflicts,
        summary: computed.summary,
        blocked: computed.blocked,
        blockReasons: computed.blockReasons,
        baseFingerprint: computed.baseFingerprint,
        createdBy: actor,
        approvedBy: null,
      })
      await p.save()
      await audit(trx, {
        publisherId,
        actor,
        action: 'plan.created',
        entityType: 'plan',
        entityId: p.id,
        summary: `Planned ${describeSummary(computed.summary)}${computed.blocked ? ' (blocked)' : ''}`,
        detail: { summary: computed.summary, blockReasons: computed.blockReasons },
      })
      return p
    })

    await eventBus.publish(TOPICS.plans, publisherId, 'plan.created', {
      planId: plan.id,
      summary: plan.summary,
    })
    return plan
  }

  /**
   * Queues a plan for application. Safe to call any number of times with the
   * same Idempotency-Key: the first call creates the job, later calls return
   * it. Reusing a key for a different request is rejected.
   */
  async requestApply(req: ApplyRequest, plan: Plan): Promise<ApplyResult> {
    const hash = requestHash(req.planId, req.approveRisky)

    const existing = await this.#findByKey(req.principal, req.idempotencyKey)
    if (existing) return this.#replay(existing, hash)

    if (plan.blocked) {
      throw ApiError.conflict('E_PLAN_BLOCKED', `Plan is blocked: ${plan.blockReasons.join(' ')}`)
    }
    if (plan.status !== 'pending') {
      // A concurrent same-key request may have just enqueued: replay it.
      const winner = await this.#findByKey(req.principal, req.idempotencyKey)
      if (winner) return this.#replay(winner, hash)
      throw ApiError.conflict(
        'E_PLAN_NOT_PENDING',
        `Plan is ${plan.status}; only a pending plan can be applied.`
      )
    }

    const risky = plan.ops.filter((o) => o.requiresApproval)
    if (risky.length > 0 && !req.approveRisky) {
      throw ApiError.unprocessable(
        'E_APPROVAL_REQUIRED',
        `${risky.length} change(s) exceed guardrails and need explicit approval (approveRisky: true).`,
        'approveRisky'
      )
    }
    if (risky.length > 0 && !req.canApprove) {
      throw ApiError.forbidden(
        `${risky.length} change(s) exceed guardrails; applying them needs the plans:approve scope.`
      )
    }

    // Refuse a plan whose view of the ad server is out of date: someone (or
    // something) changed floors since it was computed.
    const live = fingerprintFloors(await adServer().listFloors(plan.publisherId))
    if (live !== plan.baseFingerprint) {
      await this.#markStale(plan, req.principal, 'apply requested')
      throw ApiError.conflict(
        'E_PLAN_STALE',
        'The ad server changed since this plan was computed. Create a new plan.'
      )
    }

    let job: ApplyJob
    try {
      job = await this.#enqueue(req, plan, hash, risky.length)
    } catch (error) {
      // A concurrent request with the same key won the race: it either holds
      // the plan row lock (we then see status 'applying') or inserted first
      // (unique violation). Either way, replay its job instead of failing.
      const lostRace =
        isUniqueViolation(error) ||
        (error instanceof ApiError && error.code === 'E_PLAN_NOT_PENDING')
      if (lostRace) {
        const winner = await this.#findByKey(req.principal, req.idempotencyKey)
        if (winner) return this.#replay(winner, hash)
        if (isUniqueViolation(error)) {
          throw ApiError.conflict('E_PLAN_NOT_PENDING', 'Plan already has an apply job.')
        }
      }
      throw error
    }

    await eventBus.publish(TOPICS.plans, plan.publisherId, 'plan.apply_requested', {
      planId: plan.id,
      jobId: job.id,
    })
    return { job, replayed: false }
  }

  async #enqueue(
    req: ApplyRequest,
    plan: Plan,
    hash: string,
    riskyCount: number
  ): Promise<ApplyJob> {
    return db.transaction(async (trx) => {
      const locked = await Plan.query({ client: trx })
        .where('id', plan.id)
        .forUpdate()
        .firstOrFail()
      if (locked.status !== 'pending') {
        throw ApiError.conflict(
          'E_PLAN_NOT_PENDING',
          `Plan is ${locked.status}; only a pending plan can be applied.`
        )
      }
      const created = await ApplyJob.create(
        {
          planId: locked.id,
          principal: req.principal,
          idempotencyKey: req.idempotencyKey,
          requestHash: hash,
          status: 'queued',
          attempts: 0,
          maxAttempts: 5,
          nextRunAt: DateTime.now(),
          lockedAt: null,
          lastError: null,
          results: {},
        },
        { client: trx }
      )
      const risky = plan.ops.filter((o) => o.requiresApproval)
      locked.status = 'applying'
      locked.approvedBy = riskyCount > 0 ? req.principal : null
      await locked.save()
      await audit(trx, {
        publisherId: locked.publisherId,
        actor: req.principal,
        action: 'plan.apply_requested',
        entityType: 'plan',
        entityId: locked.id,
        summary:
          riskyCount > 0
            ? `Apply requested; ${riskyCount} guardrail-exceeding change(s) approved by ${req.principal}`
            : 'Apply requested',
        detail: { jobId: created.id, approvedRiskyOps: risky.map((o) => o.segmentKey) },
      })
      return created
    })
  }

  #findByKey(principal: string, key: string) {
    return ApplyJob.query().where({ principal, idempotency_key: key }).first()
  }

  #replay(job: ApplyJob, hash: string): ApplyResult {
    if (job.requestHash !== hash) {
      throw ApiError.unprocessable(
        'E_IDEMPOTENCY_MISMATCH',
        'This Idempotency-Key was already used for a different request.',
        'Idempotency-Key'
      )
    }
    return { job, replayed: true }
  }

  async #markStale(plan: Plan, actor: string, when: string) {
    await db.transaction(async (trx) => {
      const changed: unknown = await trx
        .from('plans')
        .where('id', plan.id)
        .where('status', 'pending')
        .update({ status: 'stale', updated_at: new Date() })
      const count = Array.isArray(changed) ? Number(changed[0] ?? 0) : Number(changed)
      if (count === 0) return
      await audit(trx, {
        publisherId: plan.publisherId,
        actor,
        action: 'plan.stale',
        entityType: 'plan',
        entityId: plan.id,
        summary: `Plan marked stale (${when}): ad server state no longer matches the plan's base`,
      })
    })
  }
}

export const planService = new PlanService()
