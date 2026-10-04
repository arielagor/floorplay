import { BaseModel, column } from '@adonisjs/lucid/orm'
import {
  segmentKey,
  type FloorRule as DomainRule,
  type RuleStatus,
  type Segment,
} from '@floorplay/domain'
import type { DateTime } from 'luxon'

export default class FloorRule extends BaseModel {
  static table = 'floor_rules'

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare publisherId: string

  @column()
  declare device: Segment['device']

  @column()
  declare geo: string

  @column()
  declare genre: string

  @column()
  declare demandPartner: string

  @column()
  declare segmentKey: string

  @column()
  declare floorMicros: number

  @column()
  declare status: RuleStatus

  @column()
  declare note: string

  @column()
  declare version: number

  @column()
  declare updatedBy: string

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  get segment(): Segment {
    return {
      device: this.device,
      geo: this.geo,
      genre: this.genre,
      demandPartner: this.demandPartner,
    }
  }

  setSegment(s: Segment) {
    this.device = s.device
    this.geo = s.geo
    this.genre = s.genre
    this.demandPartner = s.demandPartner
    this.segmentKey = segmentKey(s)
  }

  /** The shape the domain package and the web console work with. */
  toDomain(): DomainRule {
    return {
      id: this.id,
      publisherId: this.publisherId,
      segment: this.segment,
      floorMicros: this.floorMicros,
      status: this.status,
      note: this.note,
      version: this.version,
      updatedBy: this.updatedBy,
      updatedAt: this.updatedAt.toUTC().toISO()!,
    }
  }
}
