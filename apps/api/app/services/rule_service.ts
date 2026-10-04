import { ApiError } from '#exceptions/api_error'
import FloorRule from '#models/floor_rule'
import { audit } from '#services/audit'
import { TOPICS, eventBus } from '#services/events/bus'
import db from '@adonisjs/lucid/services/db'
import {
  describeSegment,
  formatCpm,
  validateRuleInput,
  type FieldErrors,
  type FloorRule as DomainRule,
  type RuleInput,
} from '@floorplay/domain'

export interface RulePatch {
  expectedVersion: number
  device?: string
  geo?: string
  genre?: string
  demandPartner?: string
  floorMicros?: number
  status?: 'active' | 'paused'
  note?: string
}

/** Domain field errors -> the same 422 shape VineJS produces. */
class RuleValidationError extends ApiError {
  constructor(readonly fieldErrors: FieldErrors) {
    super(422, 'E_VALIDATION_ERROR', 'Rule is invalid')
  }

  async handle(error: this, ctx: Parameters<ApiError['handle']>[1]) {
    ctx.response.status(422).send({
      errors: Object.entries(error.fieldErrors).map(([field, message]) => ({
        field,
        message,
        rule: 'domain',
      })),
    })
  }
}

const UNIQUE_ACTIVE = 'floor_rules_one_active_per_segment'

function isUniqueActiveViolation(error: unknown): boolean {
  const e = error as { code?: string; constraint?: string }
  return e?.code === '23505' && e?.constraint === UNIQUE_ACTIVE
}

function duplicateRule(): ApiError {
  return ApiError.conflict(
    'E_DUPLICATE_RULE',
    'An active rule already targets this segment. Edit or pause it instead.'
  )
}

export class RuleService {
  async list(publisherId: string): Promise<DomainRule[]> {
    const rows = await FloorRule.query()
      .where('publisher_id', publisherId)
      .orderBy('segment_key')
      .orderBy('id')
    return rows.map((r) => r.toDomain())
  }

  async create(actor: string, input: RuleInput): Promise<DomainRule> {
    const result = validateRuleInput(input)
    if (!result.ok) throw new RuleValidationError(result.errors)
    const v = result.value

    let created: FloorRule
    try {
      created = await db.transaction(async (trx) => {
        const rule = new FloorRule()
        rule.useTransaction(trx)
        rule.publisherId = v.publisherId
        rule.setSegment(v.segment)
        rule.floorMicros = v.floorMicros
        rule.status = v.status
        rule.note = v.note
        rule.version = 1
        rule.updatedBy = actor
        await rule.save()
        await audit(trx, {
          publisherId: v.publisherId,
          actor,
          action: 'rule.created',
          entityType: 'rule',
          entityId: rule.id,
          summary: `Created ${v.status} rule ${formatCpm(v.floorMicros)} on ${describeSegment(v.segment)}`,
          detail: { after: rule.toDomain() },
        })
        return rule
      })
    } catch (error) {
      if (isUniqueActiveViolation(error)) throw duplicateRule()
      throw error
    }

    const dto = created.toDomain()
    await eventBus.publish(TOPICS.rules, dto.publisherId, 'rule.created', dto)
    return dto
  }

  async update(actor: string, rule: FloorRule, patch: RulePatch): Promise<DomainRule> {
    let updated: FloorRule
    let before: DomainRule
    try {
      updated = await db.transaction(async (trx) => {
        // Re-read under a row lock so the version check and the write are atomic.
        const locked = await FloorRule.query({ client: trx })
          .where('id', rule.id)
          .forUpdate()
          .firstOrFail()
        if (locked.version !== patch.expectedVersion) {
          throw ApiError.conflict(
            'E_VERSION_CONFLICT',
            `Rule changed since you loaded it (you have v${patch.expectedVersion}, current is v${locked.version}). Reload and re-apply your edit.`,
            { current: locked.toDomain() }
          )
        }
        before = locked.toDomain()
        const result = validateRuleInput({
          publisherId: locked.publisherId,
          device: patch.device ?? locked.device,
          geo: patch.geo ?? locked.geo,
          genre: patch.genre ?? locked.genre,
          demandPartner: patch.demandPartner ?? locked.demandPartner,
          floorMicros: patch.floorMicros ?? locked.floorMicros,
          status: patch.status ?? locked.status,
          note: patch.note ?? locked.note,
        })
        if (!result.ok) throw new RuleValidationError(result.errors)
        const v = result.value
        locked.setSegment(v.segment)
        locked.floorMicros = v.floorMicros
        locked.status = v.status
        locked.note = v.note
        locked.version = locked.version + 1
        locked.updatedBy = actor
        await locked.save()
        await audit(trx, {
          publisherId: locked.publisherId,
          actor,
          action: 'rule.updated',
          entityType: 'rule',
          entityId: locked.id,
          summary: `Updated rule on ${describeSegment(v.segment)}: ${formatCpm(before.floorMicros)} -> ${formatCpm(v.floorMicros)}, ${before.status} -> ${v.status}`,
          detail: { before, after: locked.toDomain() },
        })
        return locked
      })
    } catch (error) {
      if (isUniqueActiveViolation(error)) throw duplicateRule()
      throw error
    }

    const dto = updated.toDomain()
    await eventBus.publish(TOPICS.rules, dto.publisherId, 'rule.updated', dto)
    return dto
  }

  async remove(actor: string, rule: FloorRule): Promise<void> {
    const snapshot = rule.toDomain()
    await db.transaction(async (trx) => {
      await FloorRule.query({ client: trx }).where('id', rule.id).delete()
      await audit(trx, {
        publisherId: rule.publisherId,
        actor,
        action: 'rule.deleted',
        entityType: 'rule',
        entityId: rule.id,
        summary: `Deleted rule ${formatCpm(rule.floorMicros)} on ${describeSegment(rule.segment)}`,
        detail: { before: snapshot },
      })
    })
    await eventBus.publish(TOPICS.rules, snapshot.publisherId, 'rule.deleted', snapshot)
  }
}

export const ruleService = new RuleService()
