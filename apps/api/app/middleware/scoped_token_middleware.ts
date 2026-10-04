import tokensConfig, { type TokenGrant } from '#config/tokens'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import type { Scope } from '@floorplay/domain'
import { createHash, timingSafeEqual } from 'node:crypto'

export interface Principal {
  name: string
  scopes: readonly Scope[]
  publishers: readonly string[]
}

declare module '@adonisjs/core/http' {
  interface HttpContext {
    principal: Principal
  }
}

const BEARER = /^Bearer ([A-Za-z0-9._~+/=-]{8,512})$/

function findGrant(token: string, grants: readonly TokenGrant[]): TokenGrant | undefined {
  const digest = createHash('sha256').update(token, 'utf8').digest()
  // Compare against every grant in constant time per comparison; never
  // short-circuit on a string prefix of the token.
  let match: TokenGrant | undefined
  for (const grant of grants) {
    if (timingSafeEqual(Buffer.from(grant.sha256, 'hex'), digest)) match = grant
  }
  return match
}

/**
 * Stub for real authentication (Auth0 / IAM in production). Each route names
 * exactly one required scope; the token's grant also limits which publishers
 * it can see. 401 = who are you; 403 = you may not.
 */
export default class ScopedTokenMiddleware {
  async handle(ctx: HttpContext, next: NextFn, options: { scope: Scope }) {
    const match = BEARER.exec(ctx.request.header('authorization') ?? '')
    const grant = match ? findGrant(match[1]!, tokensConfig.grants) : undefined

    if (!grant) {
      ctx.response.header('WWW-Authenticate', 'Bearer')
      return ctx.response.unauthorized({
        errors: [{ message: 'Missing or invalid bearer token', code: 'E_UNAUTHORIZED' }],
      })
    }
    if (!grant.scopes.includes(options.scope)) {
      return ctx.response.forbidden({
        errors: [
          { message: `Token "${grant.name}" lacks scope ${options.scope}`, code: 'E_SCOPE' },
        ],
      })
    }

    ctx.principal = { name: grant.name, scopes: grant.scopes, publishers: grant.publishers }
    return next()
  }
}
