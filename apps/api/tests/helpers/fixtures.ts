import { MANAGED_BY } from '@floorplay/domain'
import { TOKENS, api } from './app.js'

export async function seedFloor(
  segmentKey: string,
  floorMicros: number,
  managedBy: string | null = MANAGED_BY,
  publisherId = 'northpoint'
) {
  const { default: db } = await import('@adonisjs/lucid/services/db')
  await db.table('ad_server_floors').insert({
    publisher_id: publisherId,
    segment_key: segmentKey,
    floor_micros: floorMicros,
    managed_by: managedBy,
    updated_at: new Date(),
  })
}

export async function createRule(
  key: string,
  floorMicros: number,
  extra: Record<string, unknown> = {},
  token: string = TOKENS.console
) {
  const [device, geo, genre, demandPartner] = key.split('|')
  const res = await api('POST', '/rules', {
    token,
    body: { publisherId: 'northpoint', device, geo, genre, demandPartner, floorMicros, ...extra },
  })
  if (res.status !== 201)
    throw new Error(`createRule failed: ${res.status} ${JSON.stringify(res.body)}`)
  return res.body.data
}

export async function auditActions(): Promise<string[]> {
  const { default: db } = await import('@adonisjs/lucid/services/db')
  const rows = await db.from('audit_events').orderBy('id').select('action')
  return rows.map((r) => r.action)
}
