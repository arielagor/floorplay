import FloorRule from '#models/floor_rule'
import { requirePublisher, visibleTo } from '#services/access'
import { ruleService } from '#services/rule_service'
import {
  createRuleValidator,
  publisherQueryValidator,
  updateRuleValidator,
} from '#validators/rules'
import type { HttpContext } from '@adonisjs/core/http'

export default class RulesController {
  async index(ctx: HttpContext) {
    const { publisherId } = await publisherQueryValidator.validate(ctx.request.qs())
    requirePublisher(ctx, publisherId)
    return { data: await ruleService.list(publisherId) }
  }

  async show(ctx: HttpContext) {
    const rule = visibleTo(ctx, await FloorRule.find(ctx.params.id), 'Rule')
    return { data: rule.toDomain() }
  }

  async store(ctx: HttpContext) {
    const body = await ctx.request.validateUsing(createRuleValidator)
    requirePublisher(ctx, body.publisherId)
    const rule = await ruleService.create(ctx.principal.name, {
      publisherId: body.publisherId,
      device: body.device,
      geo: body.geo ?? '',
      genre: body.genre ?? '',
      demandPartner: body.demandPartner ?? '',
      floorMicros: body.floorMicros,
      status: body.status,
      note: body.note,
    })
    ctx.response.header('Location', `/rules/${rule.id}`)
    return ctx.response.created({ data: rule })
  }

  async update(ctx: HttpContext) {
    const rule = visibleTo(ctx, await FloorRule.find(ctx.params.id), 'Rule')
    const patch = await ctx.request.validateUsing(updateRuleValidator)
    return { data: await ruleService.update(ctx.principal.name, rule, patch) }
  }

  async destroy(ctx: HttpContext) {
    const rule = visibleTo(ctx, await FloorRule.find(ctx.params.id), 'Rule')
    await ruleService.remove(ctx.principal.name, rule)
    return ctx.response.noContent()
  }
}
