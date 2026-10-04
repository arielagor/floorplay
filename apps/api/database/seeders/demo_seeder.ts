import { BaseSeeder } from '@adonisjs/lucid/seeders'
import db from '@adonisjs/lucid/services/db'
import { MANAGED_BY } from '@floorplay/domain'
import { ruleService } from '#services/rule_service'

/**
 * Demo data for the console: one synthetic publisher ("northpoint") whose
 * rules and ad-server floors disagree in every interesting way, so the first
 * plan preview shows a create, a safe update, a guardrail-exceeding update,
 * a managed delete, and a hand-set floor that is left alone.
 *
 * Idempotent: it clears northpoint's rules and floors first. Audit history is
 * append-only and is never cleared.
 */
export default class DemoSeeder extends BaseSeeder {
  async run() {
    const publisherId = 'northpoint'
    await db.from('floor_rules').where('publisher_id', publisherId).delete()
    await db.from('ad_server_floors').where('publisher_id', publisherId).delete()

    const now = new Date()
    await db.table('ad_server_floors').multiInsert([
      {
        publisher_id: publisherId,
        segment_key: 'ctv|US|news|*',
        floor_micros: 4_000_000,
        managed_by: MANAGED_BY,
        updated_at: now,
      },
      {
        publisher_id: publisherId,
        segment_key: 'ctv|US|sports|*',
        floor_micros: 5_000_000,
        managed_by: MANAGED_BY,
        updated_at: now,
      },
      {
        publisher_id: publisherId,
        segment_key: 'mobile|GB|*|*',
        floor_micros: 1_500_000,
        managed_by: MANAGED_BY,
        updated_at: now,
      },
      // Set by hand in the ad server UI: the planner must never touch it.
      {
        publisher_id: publisherId,
        segment_key: 'ctv|CA|*|*',
        floor_micros: 2_000_000,
        managed_by: null,
        updated_at: now,
      },
    ])

    const rules = [
      {
        device: 'ctv',
        geo: 'US',
        genre: 'news',
        floorMicros: 4_400_000,
        note: 'Election coverage demand',
      },
      {
        device: 'ctv',
        geo: 'US',
        genre: 'sports',
        floorMicros: 3_000_000,
        note: 'Off-season; fill rate fell',
      },
      {
        device: 'ctv',
        geo: 'US',
        genre: 'sports',
        demandPartner: 'pubmatic',
        floorMicros: 6_500_000,
        note: 'NFL season PMP',
      },
      { device: 'ctv', geo: 'CA', floorMicros: 2_500_000 },
      {
        device: 'desktop',
        geo: 'US',
        floorMicros: 900_000,
        status: 'paused' as const,
        note: 'Test later',
      },
    ]
    for (const r of rules) {
      await ruleService.create('seed', { publisherId, genre: '*', demandPartner: '*', ...r })
    }
  }
}
