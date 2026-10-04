import { ApiError } from '#exceptions/api_error'
import type { HttpContext } from '@adonisjs/core/http'
import type { Scope } from '@floorplay/domain'

/** 403 when the caller names a publisher outside its grant (e.g. ?publisherId=). */
export function requirePublisher(ctx: HttpContext, publisherId: string) {
  if (!ctx.principal.publishers.includes(publisherId)) {
    throw ApiError.forbidden(
      `Token "${ctx.principal.name}" has no access to publisher ${publisherId}`
    )
  }
}

/**
 * For a resource looked up by id: answer 404, not 403, when it belongs to a
 * publisher outside the grant, so ids cannot be probed across tenants.
 */
export function visibleTo<T extends { publisherId: string }>(
  ctx: HttpContext,
  row: T | null,
  what: string
): T {
  if (!row || !ctx.principal.publishers.includes(row.publisherId)) throw ApiError.notFound(what)
  return row
}

export function hasScope(ctx: HttpContext, scope: Scope): boolean {
  return ctx.principal.scopes.includes(scope)
}
