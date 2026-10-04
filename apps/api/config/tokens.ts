import env from '#start/env'
import { isScope, isValidPublisherId, type Scope } from '@floorplay/domain'

/**
 * A grant is what one bearer token may do: which scopes, for which
 * publishers. This is a stub for an identity provider (Auth0 or similar in a
 * production stack): the shape a verified JWT's claims would be mapped into.
 */
export interface TokenGrant {
  name: string
  /** Hex SHA-256 of the bearer token. The token itself is never configured. */
  sha256: string
  scopes: Scope[]
  publishers: string[]
}

export function parseGrants(raw: string): TokenGrant[] {
  const parsed: unknown = JSON.parse(raw)
  if (!Array.isArray(parsed)) throw new Error('API_TOKEN_GRANTS must be a JSON array')
  return parsed.map((g, i) => {
    const where = `API_TOKEN_GRANTS[${i}]`
    if (typeof g !== 'object' || g === null) throw new Error(`${where} must be an object`)
    const { name, sha256, scopes, publishers } = g as Record<string, unknown>
    if (typeof name !== 'string' || name.length === 0) throw new Error(`${where}.name is required`)
    if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) {
      throw new Error(`${where}.sha256 must be 64 lowercase hex chars`)
    }
    if (!Array.isArray(scopes) || !scopes.every((s) => typeof s === 'string' && isScope(s))) {
      throw new Error(`${where}.scopes contains an unknown scope`)
    }
    if (
      !Array.isArray(publishers) ||
      publishers.length === 0 ||
      !publishers.every((p) => typeof p === 'string' && isValidPublisherId(p))
    ) {
      throw new Error(`${where}.publishers must list at least one valid publisher id`)
    }
    return { name, sha256, scopes: scopes as Scope[], publishers: publishers as string[] }
  })
}

const tokensConfig = {
  grants: parseGrants(env.get('API_TOKEN_GRANTS')),
}

export default tokensConfig
