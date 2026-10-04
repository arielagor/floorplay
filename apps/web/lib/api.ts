import 'server-only'

import { connection } from 'next/server'
import type { ApiErrorItem, AuditEvent, Floor, Job, Plan, Rule } from './types'

/**
 * The only module that talks to the API. It runs on the server and holds the
 * console's scoped token, which therefore never reaches the browser.
 */

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly errors: ApiErrorItem[],
    readonly body: Record<string, unknown> = {}
  ) {
    super(errors.map((e) => e.message).join(' ') || `API request failed (${status})`)
    this.name = 'ApiRequestError'
  }

  get code(): string | undefined {
    return this.errors[0]?.code
  }
}

export function config() {
  const url = process.env.API_URL
  const token = process.env.API_TOKEN
  if (!url || !token) {
    throw new Error('API_URL and API_TOKEN must be set for the console (see apps/web/.env.example).')
  }
  return { url: url.replace(/\/$/, ''), token }
}

/** The publisher this console instance manages. Read at request time, never baked in at build. */
export function publisherId(): string {
  return process.env.PUBLISHER_ID ?? 'northpoint'
}

interface RequestOptions {
  body?: unknown
  headers?: Record<string, string>
}

export async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  // Opt out of prerendering: every page reflects live API state.
  await connection()
  const { url, token } = config()
  const res = await fetch(`${url}${path}`, {
    method,
    cache: 'no-store',
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${token}`,
      ...(opts.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...opts.headers,
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  })
  if (res.status === 204) return undefined as T
  const text = await res.text()
  let parsed: Record<string, unknown> = {}
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    parsed = {}
  }
  if (!res.ok) {
    const errors = Array.isArray(parsed.errors)
      ? (parsed.errors as ApiErrorItem[])
      : [{ message: `API request failed (${res.status})` }]
    throw new ApiRequestError(res.status, errors, parsed)
  }
  return parsed as T
}

const q = (pub: string) => `publisherId=${encodeURIComponent(pub)}`

export const api = {
  listRules: async (pub: string) => (await request<{ data: Rule[] }>('GET', `/rules?${q(pub)}`)).data,
  getRule: async (id: string) => (await request<{ data: Rule }>('GET', `/rules/${encodeURIComponent(id)}`)).data,
  createRule: async (body: Record<string, unknown>) =>
    (await request<{ data: Rule }>('POST', '/rules', { body })).data,
  updateRule: async (id: string, body: Record<string, unknown>) =>
    (await request<{ data: Rule }>('PATCH', `/rules/${encodeURIComponent(id)}`, { body })).data,
  deleteRule: (id: string) => request<void>('DELETE', `/rules/${encodeURIComponent(id)}`),
  listFloors: async (pub: string) => (await request<{ data: Floor[] }>('GET', `/ad-server/floors?${q(pub)}`)).data,
  listPlans: async (pub: string) => (await request<{ data: Plan[] }>('GET', `/plans?${q(pub)}`)).data,
  getPlan: async (id: string) => (await request<{ data: Plan }>('GET', `/plans/${encodeURIComponent(id)}`)).data,
  createPlan: async (pub: string) =>
    (await request<{ data: Plan }>('POST', '/plans', { body: { publisherId: pub } })).data,
  applyPlan: async (id: string, idempotencyKey: string, approveRisky: boolean) =>
    (
      await request<{ data: Job }>('POST', `/plans/${encodeURIComponent(id)}/apply`, {
        body: { approveRisky },
        headers: { 'idempotency-key': idempotencyKey },
      })
    ).data,
  getJob: async (id: string) => (await request<{ data: Job }>('GET', `/jobs/${encodeURIComponent(id)}`)).data,
  listAudit: (pub: string, before?: number) =>
    request<{ data: AuditEvent[]; nextBefore: number | null }>(
      'GET',
      `/audit?${q(pub)}&limit=25${before ? `&before=${before}` : ''}`
    ),
}
