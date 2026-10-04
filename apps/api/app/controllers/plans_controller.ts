import { ApiError } from '#exceptions/api_error'
import ApplyJob from '#models/apply_job'
import Plan from '#models/plan'
import { hasScope, requirePublisher, visibleTo } from '#services/access'
import { planService } from '#services/plan_service'
import { presentJob, presentPlan } from '#services/presenters'
import { publisherQueryValidator } from '#validators/rules'
import { IDEMPOTENCY_KEY, applyPlanValidator, createPlanValidator } from '#validators/plans'
import type { HttpContext } from '@adonisjs/core/http'

export default class PlansController {
  async index(ctx: HttpContext) {
    const { publisherId } = await publisherQueryValidator.validate(ctx.request.qs())
    requirePublisher(ctx, publisherId)
    const plans = await Plan.query()
      .where('publisher_id', publisherId)
      .orderBy('created_at', 'desc')
      .limit(50)
    return { data: plans.map(presentPlan) }
  }

  async show(ctx: HttpContext) {
    const plan = visibleTo(ctx, await Plan.find(ctx.params.id), 'Plan')
    const job = await ApplyJob.findBy('plan_id', plan.id)
    return { data: { ...presentPlan(plan), job: job ? presentJob(job) : null } }
  }

  /** POST /plans: compute and store a diff against current ad-server state. Changes nothing. */
  async store(ctx: HttpContext) {
    const { publisherId } = await ctx.request.validateUsing(createPlanValidator)
    requirePublisher(ctx, publisherId)
    const plan = await planService.create(ctx.principal.name, publisherId)
    ctx.response.header('Location', `/plans/${plan.id}`)
    return ctx.response.created({ data: presentPlan(plan) })
  }

  /** POST /plans/:id/apply: queue the plan for the background worker. Requires Idempotency-Key. */
  async apply(ctx: HttpContext) {
    const key = ctx.request.header('idempotency-key') ?? ''
    if (!IDEMPOTENCY_KEY.test(key)) {
      throw new ApiError(
        400,
        'E_IDEMPOTENCY_KEY',
        'Idempotency-Key header is required (8-200 chars of A-Z a-z 0-9 _ -).',
        'Idempotency-Key'
      )
    }
    const plan = visibleTo(ctx, await Plan.find(ctx.params.id), 'Plan')
    const { approveRisky } = await ctx.request.validateUsing(applyPlanValidator)

    const { job, replayed } = await planService.requestApply(
      {
        principal: ctx.principal.name,
        canApprove: hasScope(ctx, 'plans:approve'),
        planId: plan.id,
        idempotencyKey: key,
        approveRisky: approveRisky ?? false,
      },
      plan
    )
    ctx.response.header('Location', `/jobs/${job.id}`)
    if (replayed) ctx.response.header('Idempotent-Replayed', 'true')
    return ctx.response.status(202).send({ data: presentJob(job) })
  }
}
