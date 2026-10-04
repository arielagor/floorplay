import ApplyJob from '#models/apply_job'
import AuditEvent from '#models/audit_event'
import Plan from '#models/plan'
import { requirePublisher, visibleTo } from '#services/access'
import { adServer } from '#services/ad_server/index'
import { presentAudit, presentJob } from '#services/presenters'
import { publisherQueryValidator } from '#validators/rules'
import type { HttpContext } from '@adonisjs/core/http'
import vine from '@vinejs/vine'

const auditQuery = vine.compile(
  vine.object({
    publisherId: vine.string().trim().maxLength(63),
    /** Keyset pagination: return events with id < before. */
    before: vine.number().withoutDecimals().positive().optional(),
    limit: vine.number().withoutDecimals().range([1, 200]).optional(),
  })
)

export default class ReadController {
  async adServerFloors(ctx: HttpContext) {
    const { publisherId } = await publisherQueryValidator.validate(ctx.request.qs())
    requirePublisher(ctx, publisherId)
    return { data: await adServer().listFloors(publisherId) }
  }

  async job(ctx: HttpContext) {
    const job = await ApplyJob.find(ctx.params.id)
    const plan = job ? await Plan.find(job.planId) : null
    visibleTo(ctx, plan, 'Job')
    return { data: presentJob(job!) }
  }

  async audit(ctx: HttpContext) {
    const { publisherId, before, limit = 50 } = await auditQuery.validate(ctx.request.qs())
    requirePublisher(ctx, publisherId)
    const q = AuditEvent.query()
      .where('publisher_id', publisherId)
      .orderBy('id', 'desc')
      .limit(limit + 1)
    if (before) q.where('id', '<', before)
    const rows = await q
    const page = rows.slice(0, limit)
    return {
      data: page.map(presentAudit),
      nextBefore: rows.length > limit ? page[page.length - 1]!.id : null,
    }
  }
}
