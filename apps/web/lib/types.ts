import type {
  AdServerFloor,
  FieldErrors,
  FloorRule,
  PlanOp,
  PlanSkip,
  PlanSummary,
  RuleConflict,
} from '@floorplay/domain'

/** Response shapes of the API. Domain types are shared; these add the envelope fields. */

export type Rule = FloorRule
export type Floor = AdServerFloor

export type PlanStatus = 'pending' | 'applying' | 'applied' | 'partially_applied' | 'failed' | 'stale'
export type JobStatus = 'queued' | 'running' | 'done' | 'dead'

export interface OpResult {
  outcome: 'applied' | 'failed'
  attempts: number
  lastStatus: number | null
  error: string | null
  delaysMs: number[]
}

export interface Job {
  id: string
  planId: string
  status: JobStatus
  attempts: number
  maxAttempts: number
  lastError: string | null
  results: Record<string, OpResult>
  createdAt: string
  updatedAt: string
}

export interface Plan {
  id: string
  publisherId: string
  status: PlanStatus
  ops: PlanOp[]
  skipped: PlanSkip[]
  conflicts: RuleConflict[]
  summary: PlanSummary
  blocked: boolean
  blockReasons: string[]
  baseFingerprint: string
  createdBy: string
  approvedBy: string | null
  createdAt: string
  updatedAt: string
  job?: Job | null
}

export interface AuditEvent {
  id: number
  publisherId: string
  actor: string
  action: string
  entityType: string
  entityId: string
  summary: string
  detail: Record<string, unknown> | null
  createdAt: string
}

export interface ApiErrorItem {
  message: string
  code?: string
  field?: string
  rule?: string
}

/** What a server action hands back to its form. */
export interface FormState {
  ok: boolean
  message: string | null
  fieldErrors: FieldErrors
  /** Echo of what was submitted, so a failed submit keeps the operator's input. */
  values: Record<string, string>
}

export const EMPTY_FORM_STATE: FormState = { ok: false, message: null, fieldErrors: {}, values: {} }
