import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { randomUUID } from 'node:crypto'
import { ActionButton } from '@/components/ActionButton'
import { ApplyForm } from '@/components/ApplyForm'
import { AutoRefresh } from '@/components/AutoRefresh'
import { PlanDiff } from '@/components/PlanDiff'
import { applyPlanAction, createPlanAction } from '@/lib/actions'
import { ApiRequestError, api } from '@/lib/api'
import { formatWhen, jobStatusLabel, planStatusLabel } from '@/lib/format'
import type { Plan } from '@/lib/types'

export const metadata: Metadata = { title: 'Plan' }

async function loadPlan(id: string): Promise<Plan> {
  try {
    return await api.getPlan(id)
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) notFound()
    throw error
  }
}

export default async function PlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams])
  const plan = await loadPlan(id)
  const job = plan.job ?? null
  const running = job !== null && (job.status === 'queued' || job.status === 'running')
  const risky = plan.ops.filter((o) => o.requiresApproval).length
  const canApply = plan.status === 'pending' && !plan.blocked && plan.ops.length > 0

  return (
    <>
      <p className="breadcrumb">
        <Link href="/plans">Plans</Link> / {formatWhen(plan.createdAt)}
      </p>
      <div className="page-head">
        <div>
          <h1>Plan preview</h1>
          <p className="hint">
            {planStatusLabel(plan.status)}. Computed by {plan.createdBy} at {formatWhen(plan.createdAt)}
            {plan.approvedBy ? `; risky changes approved by ${plan.approvedBy}` : ''}.
          </p>
        </div>
      </div>

      {sp.queued ? (
        <p role="status" className="notice notice-ok">
          Queued. The worker applies each change with retries and records every attempt.
        </p>
      ) : null}

      <PlanDiff plan={plan} />

      {plan.status === 'stale' ? (
        <section className="notice notice-error" aria-labelledby="stale-heading">
          <h2 id="stale-heading">This plan is out of date</h2>
          <p>The ad server changed after it was computed, so it can no longer be applied as reviewed.</p>
          <ActionButton action={createPlanAction} label="Preview a new plan" pendingLabel="Computing..." />
        </section>
      ) : null}

      {canApply ? (
        <ApplyForm
          action={applyPlanAction}
          planId={plan.id}
          idempotencyKey={`web-${randomUUID()}`}
          opCount={plan.ops.length}
          riskyCount={risky}
        />
      ) : null}

      {job ? (
        <section aria-labelledby="job-heading" className="job">
          <h2 id="job-heading">Apply job</h2>
          <dl className="facts">
            <div>
              <dt>Status</dt>
              <dd>{jobStatusLabel(job.status)}</dd>
            </div>
            <div>
              <dt>Attempts</dt>
              <dd>
                {job.attempts} of {job.maxAttempts}
              </dd>
            </div>
            <div>
              <dt>Last error</dt>
              <dd>{job.lastError ?? <span className="muted">none</span>}</dd>
            </div>
            <div>
              <dt>Updated</dt>
              <dd>{formatWhen(job.updatedAt)}</dd>
            </div>
          </dl>
          <AutoRefresh active={running} />
        </section>
      ) : null}
    </>
  )
}
