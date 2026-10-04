import { BaseModel, column } from '@adonisjs/lucid/orm'
import type { DateTime } from 'luxon'

export default class AuditEvent extends BaseModel {
  static table = 'audit_events'

  @column({ isPrimary: true, consume: (v: string | number) => Number(v) })
  declare id: number

  @column()
  declare publisherId: string

  @column()
  declare actor: string

  @column()
  declare action: string

  @column()
  declare entityType: string

  @column()
  declare entityId: string

  @column()
  declare summary: string

  @column({ prepare: (v: unknown) => JSON.stringify(v) })
  declare detail: Record<string, unknown>

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime
}
