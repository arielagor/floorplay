import db from '@adonisjs/lucid/services/db'
import {
  MANAGED_BY,
  parseSegmentKey,
  segmentKey,
  type AdServerFloor,
  type Segment,
} from '@floorplay/domain'
import { AdServerError, type AdServerAdapter } from './adapter.js'

export interface FaultOptions {
  /** Probability (0..1) that a write fails. */
  rate: number
  random?: () => number
  /**
   * Scripted statuses consumed in order before random faults apply. `null`
   * means "succeed". Lets tests describe an exact failure sequence.
   */
  script?: Array<number | null>
}

/**
 * A SYNTHETIC ad server backed by the ad_server_floors table. It behaves like
 * a real platform in the ways that matter here: writes are idempotent, and it
 * throttles (429 with Retry-After) or falls over (503) some of the time.
 */
export class MockAdServerAdapter implements AdServerAdapter {
  readonly name = 'mock-ad-server'
  #faults: Required<Omit<FaultOptions, 'script'>> & { script: Array<number | null> }
  /** Every write attempt, including failed ones. Tests assert on it. */
  readonly calls: Array<{ op: 'set' | 'delete'; segmentKey: string; status: number }> = []

  constructor(faults: FaultOptions = { rate: 0 }) {
    this.#faults = {
      rate: faults.rate,
      random: faults.random ?? Math.random,
      script: [...(faults.script ?? [])],
    }
  }

  async listFloors(publisherId: string): Promise<AdServerFloor[]> {
    const rows = await db
      .from('ad_server_floors')
      .where('publisher_id', publisherId)
      .orderBy('segment_key')
    return rows.map((r) => ({
      segment: parseSegmentKey(r.segment_key),
      floorMicros: Number(r.floor_micros),
      managedBy: r.managed_by,
    }))
  }

  async setFloor(publisherId: string, segment: Segment, floorMicros: number): Promise<void> {
    const key = segmentKey(segment)
    this.#maybeFail('set', key)
    await db.rawQuery(
      `INSERT INTO ad_server_floors (publisher_id, segment_key, floor_micros, managed_by, updated_at)
       VALUES (?, ?, ?, ?, now())
       ON CONFLICT (publisher_id, segment_key)
       DO UPDATE SET floor_micros = EXCLUDED.floor_micros, managed_by = EXCLUDED.managed_by, updated_at = now()`,
      [publisherId, key, floorMicros, MANAGED_BY]
    )
    this.calls.push({ op: 'set', segmentKey: key, status: 200 })
  }

  async deleteFloor(publisherId: string, segment: Segment): Promise<void> {
    const key = segmentKey(segment)
    this.#maybeFail('delete', key)
    // Delete-if-present, and only floors this service manages.
    await db
      .from('ad_server_floors')
      .where({ publisher_id: publisherId, segment_key: key, managed_by: MANAGED_BY })
      .delete()
    this.calls.push({ op: 'delete', segmentKey: key, status: 200 })
  }

  #maybeFail(op: 'set' | 'delete', key: string) {
    let status: number | null = null
    if (this.#faults.script.length > 0) {
      status = this.#faults.script.shift() ?? null
    } else if (this.#faults.random() < this.#faults.rate) {
      status = this.#faults.random() < 0.5 ? 429 : 503
    }
    if (status === null) return
    this.calls.push({ op, segmentKey: key, status })
    throw new AdServerError(
      status,
      status === 429 ? 'rate limited by ad server' : `ad server returned ${status}`,
      status === 429 ? 50 : null
    )
  }
}
