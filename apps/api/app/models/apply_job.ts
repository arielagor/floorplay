import { BaseModel, column } from '@adonisjs/lucid/orm'
import type { DateTime } from 'luxon'

export type JobStatus = 'queued' | 'running' | 'done' | 'dead'

/** Outcome of one op, keyed by segment key in ApplyJob.results. */
export interface OpResult {
  outcome: 'applied' | 'failed'
  attempts: number
  lastStatus: number | null
  error: string | null
  /** Delays actually waited between attempts, for the audit trail. */
  delaysMs: number[]
}

export default class ApplyJob extends BaseModel {
  static table = 'apply_jobs'

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare planId: string

  @column()
  declare principal: string

  @column()
  declare idempotencyKey: string

  @column({ serializeAs: null })
  declare requestHash: string

  @column()
  declare status: JobStatus

  @column()
  declare attempts: number

  @column()
  declare maxAttempts: number

  @column.dateTime()
  declare nextRunAt: DateTime

  @column.dateTime()
  declare lockedAt: DateTime | null

  @column()
  declare lastError: string | null

  @column({ prepare: (v: unknown) => JSON.stringify(v) })
  declare results: Record<string, OpResult>

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
