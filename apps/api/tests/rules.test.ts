import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TOKENS, api, bootApp, resetDatabase, shutdownApp } from './helpers/app.js'
import { auditActions, createRule } from './helpers/fixtures.js'

let eventBus: (typeof import('../app/services/events/bus.js'))['eventBus']

beforeAll(async () => {
  await bootApp()
  ;({ eventBus } = await import('#services/events/bus'))
})
afterAll(async () => {
  await shutdownApp()
})
beforeEach(async () => {
  await resetDatabase()
  eventBus.reset()
})

describe('POST /rules', () => {
  it('creates a normalised rule, audits it and publishes an event', async () => {
    const res = await api('POST', '/rules', {
      body: {
        publisherId: 'northpoint',
        device: 'CTV',
        geo: 'us',
        genre: 'Sports',
        demandPartner: '',
        floorMicros: 6_000_000,
        note: 'NFL season',
      },
    })
    expect(res.status).toBe(201)
    expect(res.headers.get('location')).toBe(`/rules/${res.body.data.id}`)
    expect(res.body.data).toMatchObject({
      publisherId: 'northpoint',
      segment: { device: 'ctv', geo: 'US', genre: 'sports', demandPartner: '*' },
      floorMicros: 6_000_000,
      status: 'active',
      version: 1,
      updatedBy: 'console',
      note: 'NFL season',
    })
    expect(await auditActions()).toEqual(['rule.created'])
    expect(eventBus.published.map((e) => e.type)).toEqual(['rule.created'])
    expect(eventBus.published[0]!.key).toBe('northpoint')
  })

  it('422s a shape error from VineJS', async () => {
    const res = await api('POST', '/rules', { body: { publisherId: 'northpoint', device: 'ctv' } })
    expect(res.status).toBe(422)
    expect(res.body.errors.map((e: { field: string }) => e.field)).toContain('floorMicros')
  })

  it('422s domain errors with every bad field at once, in the same shape', async () => {
    const res = await api('POST', '/rules', {
      body: { publisherId: 'northpoint', device: 'fridge', geo: 'U1', floorMicros: 5 },
    })
    expect(res.status).toBe(422)
    expect(res.body.errors.map((e: { field: string }) => e.field).sort()).toEqual([
      'device',
      'floorMicros',
      'geo',
    ])
    expect(await auditActions()).toEqual([])
  })

  it('409s a second active rule for the same segment (enforced by a partial unique index)', async () => {
    await createRule('ctv|US|sports|*', 5_000_000)
    const res = await api('POST', '/rules', {
      body: {
        publisherId: 'northpoint',
        device: 'ctv',
        geo: 'US',
        genre: 'sports',
        floorMicros: 6_000_000,
      },
    })
    expect(res.status).toBe(409)
    expect(res.body.errors[0].code).toBe('E_DUPLICATE_RULE')
    expect(await auditActions()).toEqual(['rule.created']) // the failed insert left no audit row
  })

  it('allows a paused rule alongside an active one for the same segment', async () => {
    await createRule('ctv|US|sports|*', 5_000_000)
    await createRule('ctv|US|sports|*', 9_000_000, { status: 'paused' })
    const list = await api('GET', '/rules?publisherId=northpoint')
    expect(list.body.data).toHaveLength(2)
  })
})

describe('PATCH /rules/:id', () => {
  it('updates with optimistic concurrency and bumps the version', async () => {
    const rule = await createRule('ctv|US|sports|*', 5_000_000)
    const res = await api('PATCH', `/rules/${rule.id}`, {
      body: { expectedVersion: 1, floorMicros: 5_500_000 },
    })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ floorMicros: 5_500_000, version: 2 })
    expect(await auditActions()).toEqual(['rule.created', 'rule.updated'])
  })

  it('409s a stale version and returns the current rule so the editor can reload', async () => {
    const rule = await createRule('ctv|US|sports|*', 5_000_000)
    await api('PATCH', `/rules/${rule.id}`, {
      body: { expectedVersion: 1, floorMicros: 5_500_000 },
    })
    const res = await api('PATCH', `/rules/${rule.id}`, {
      body: { expectedVersion: 1, floorMicros: 4_000_000 },
    })
    expect(res.status).toBe(409)
    expect(res.body.errors[0].code).toBe('E_VERSION_CONFLICT')
    expect(res.body.current).toMatchObject({ version: 2, floorMicros: 5_500_000 })
  })

  it('409s re-activating a rule onto a segment that already has an active rule', async () => {
    await createRule('ctv|US|sports|*', 5_000_000)
    const paused = await createRule('ctv|US|sports|*', 9_000_000, { status: 'paused' })
    const res = await api('PATCH', `/rules/${paused.id}`, {
      body: { expectedVersion: 1, status: 'active' },
    })
    expect(res.status).toBe(409)
    expect(res.body.errors[0].code).toBe('E_DUPLICATE_RULE')
  })

  it('422s an invalid patch without changing the rule', async () => {
    const rule = await createRule('ctv|US|sports|*', 5_000_000)
    const res = await api('PATCH', `/rules/${rule.id}`, {
      body: { expectedVersion: 1, floorMicros: 1 },
    })
    expect(res.status).toBe(422)
    const after = await api('GET', `/rules/${rule.id}`)
    expect(after.body.data).toMatchObject({ floorMicros: 5_000_000, version: 1 })
  })
})

describe('DELETE /rules/:id and the audit log', () => {
  it('deletes, audits with a snapshot, and pages the audit log newest first', async () => {
    const a = await createRule('ctv|US|sports|*', 5_000_000)
    await createRule('ctv|US|news|*', 4_000_000)
    const del = await api('DELETE', `/rules/${a.id}`)
    expect(del.status).toBe(204)
    expect((await api('GET', `/rules/${a.id}`)).status).toBe(404)

    const page1 = await api('GET', '/audit?publisherId=northpoint&limit=2')
    expect(page1.body.data.map((e: { action: string }) => e.action)).toEqual([
      'rule.deleted',
      'rule.created',
    ])
    expect(page1.body.data[0].detail.before.id).toBe(a.id)
    const page2 = await api(
      'GET',
      `/audit?publisherId=northpoint&limit=2&before=${page1.body.nextBefore}`
    )
    expect(page2.body.data).toHaveLength(1)
    expect(page2.body.nextBefore).toBeNull()
  })

  it('keeps the audit table append-only at the database level', async () => {
    await createRule('ctv|US|sports|*', 5_000_000)
    const { default: db } = await import('@adonisjs/lucid/services/db')
    await expect(db.rawQuery("UPDATE audit_events SET actor = 'mallory'")).rejects.toThrow(
      /append-only/
    )
    await expect(db.rawQuery('DELETE FROM audit_events')).rejects.toThrow(/append-only/)
  })

  it('requires audit:read for the audit log', async () => {
    const res = await api('GET', '/audit?publisherId=northpoint', { token: TOKENS.otherPublisher })
    expect(res.status).toBe(403)
  })
})
