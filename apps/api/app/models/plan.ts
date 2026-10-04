import { BaseModel, column } from '@adonisjs/lucid/orm'
import type { PlanOp, PlanSkip, PlanSummary, RuleConflict } from '@floorplay/domain'
import type { DateTime } from 'luxon'

export type PlanStatus =
  'pending' | 'applying' | 'applied' | 'partially_applied' | 'failed' | 'stale'

const json = { prepare: (v: unknown) => JSON.stringify(v) }

export default class Plan extends BaseModel {
  static table = 'plans'

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare publisherId: string

  @column()
  declare status: PlanStatus

  @column(json)
  declare ops: PlanOp[]

  @column(json)
  declare skipped: PlanSkip[]

  @column(json)
  declare conflicts: RuleConflict[]

  @column(json)
  declare summary: PlanSummary

  @column()
  declare blocked: boolean

  @column(json)
  declare blockReasons: string[]

  @column()
  declare baseFingerprint: string

  @column()
  declare createdBy: string

  @column()
  declare approvedBy: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
