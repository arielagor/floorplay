import type ApplyJob from '#models/apply_job'
import type AuditEvent from '#models/audit_event'
import type Plan from '#models/plan'

/**
 * Explicit response shapes. Models are never serialised directly, so adding a
 * column can never leak it into the API by accident.
 */
export function presentPlan(plan: Plan) {
  return {
    id: plan.id,
    publisherId: plan.publisherId,
    status: plan.status,
    ops: plan.ops,
    skipped: plan.skipped,
    conflicts: plan.conflicts,
    summary: plan.summary,
    blocked: plan.blocked,
    blockReasons: plan.blockReasons,
    baseFingerprint: plan.baseFingerprint,
    createdBy: plan.createdBy,
    approvedBy: plan.approvedBy,
    createdAt: plan.createdAt.toUTC().toISO(),
    updatedAt: plan.updatedAt.toUTC().toISO(),
  }
}

export function presentJob(job: ApplyJob) {
  return {
    id: job.id,
    planId: job.planId,
    status: job.status,
    attempts: job.attempts,
    maxAttempts: job.maxAttempts,
    lastError: job.lastError,
    results: job.results,
    createdAt: job.createdAt.toUTC().toISO(),
    updatedAt: job.updatedAt.toUTC().toISO(),
  }
}

export function presentAudit(e: AuditEvent) {
  return {
    id: e.id,
    publisherId: e.publisherId,
    actor: e.actor,
    action: e.action,
    entityType: e.entityType,
    entityId: e.entityId,
    summary: e.summary,
    detail: e.detail,
    createdAt: e.createdAt.toUTC().toISO(),
  }
}
