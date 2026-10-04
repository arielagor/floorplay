import type { JobStatus, PlanStatus } from './types'

const PLAN_STATUS: Record<PlanStatus, string> = {
  pending: 'Ready to apply',
  applying: 'Applying',
  applied: 'Applied',
  partially_applied: 'Partly applied',
  failed: 'Failed',
  stale: 'Out of date',
}

const JOB_STATUS: Record<JobStatus, string> = {
  queued: 'Queued',
  running: 'Running',
  done: 'Finished',
  dead: 'Gave up after retries',
}

export const planStatusLabel = (s: PlanStatus) => PLAN_STATUS[s] ?? s
export const jobStatusLabel = (s: JobStatus) => JOB_STATUS[s] ?? s

/** Fixed format and zone so server and client render the same string. */
export function formatWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`
}
