import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { parseGrants } from '../config/tokens.js'
import { TOKENS, api, bootApp, resetDatabase, shutdownApp } from './helpers/app.js'
import { createRule } from './helpers/fixtures.js'

beforeAll(async () => {
  await bootApp()
})
afterAll(async () => {
  await shutdownApp()
})
beforeEach(async () => {
  await resetDatabase()
})

describe('scoped bearer tokens', () => {
  it('401s without a token, with a WWW-Authenticate challenge', async () => {
    const res = await api('GET', '/rules?publisherId=northpoint', { token: null })
    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toBe('Bearer')
    expect(res.body.errors[0].code).toBe('E_UNAUTHORIZED')
  })

  it('401s an unknown token', async () => {
    const res = await api('GET', '/rules?publisherId=northpoint', { token: 'not-a-real-token' })
    expect(res.status).toBe(401)
  })

  it('401s a malformed Authorization header', async () => {
    const res = await api('GET', '/rules?publisherId=northpoint', {
      token: null,
      headers: { authorization: 'Basic dXNlcjpwYXNz' },
    })
    expect(res.status).toBe(401)
  })

  it('403s a token without the route scope (read-only cannot write)', async () => {
    const res = await api('POST', '/rules', {
      token: TOKENS.readonly,
      body: { publisherId: 'northpoint', device: 'ctv', floorMicros: 1_000_000 },
    })
    expect(res.status).toBe(403)
    expect(res.body.errors[0].message).toMatch(/lacks scope rules:write/)
  })

  it('403s a publisher outside the grant on list endpoints', async () => {
    const res = await api('GET', '/rules?publisherId=northpoint', { token: TOKENS.otherPublisher })
    expect(res.status).toBe(403)
  })

  it('404s (not 403s) a resource id owned by another publisher', async () => {
    const rule = await createRule('ctv|US|sports|*', 5_000_000)
    const res = await api('GET', `/rules/${rule.id}`, { token: TOKENS.otherPublisher })
    expect(res.status).toBe(404)
  })

  it('404s a non-uuid id before it reaches Postgres', async () => {
    const res = await api('GET', `/rules/1%20OR%201=1`)
    expect(res.status).toBe(404)
  })

  it('refuses to write a rule for a publisher outside the grant', async () => {
    const res = await api('POST', '/rules', {
      token: TOKENS.otherPublisher,
      body: { publisherId: 'northpoint', device: 'ctv', floorMicros: 1_000_000 },
    })
    expect(res.status).toBe(403)
  })
})

describe('parseGrants (token config is validated at boot)', () => {
  const ok = {
    name: 'x',
    sha256: 'a'.repeat(64),
    scopes: ['rules:read'],
    publishers: ['northpoint'],
  }

  it('accepts a valid grant', () => {
    expect(parseGrants(JSON.stringify([ok]))).toHaveLength(1)
  })

  it.each([
    ['not an array', '{}', /JSON array/],
    ['not an object', '[1]', /must be an object/],
    ['no name', JSON.stringify([{ ...ok, name: '' }]), /name is required/],
    ['bad digest', JSON.stringify([{ ...ok, sha256: 'xyz' }]), /64 lowercase hex/],
    ['unknown scope', JSON.stringify([{ ...ok, scopes: ['admin'] }]), /unknown scope/],
    ['no publishers', JSON.stringify([{ ...ok, publishers: [] }]), /at least one valid publisher/],
  ])('rejects %s', (_label, raw, message) => {
    expect(() => parseGrants(raw)).toThrow(message)
  })
})
