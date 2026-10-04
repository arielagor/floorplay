/**
 * Token scopes. Each API route names the one scope it needs, and a token
 * carries only the scopes its holder's job requires (least privilege). The
 * web console's server-side token, for example, has no approve scope.
 */
export const SCOPES = [
  'rules:read',
  'rules:write',
  'plans:create',
  'plans:apply',
  /** Apply a plan containing ops that exceed the guardrails. A human-held scope. */
  'plans:approve',
  'audit:read',
] as const

export type Scope = (typeof SCOPES)[number]

export function isScope(value: string): value is Scope {
  return (SCOPES as readonly string[]).includes(value)
}
