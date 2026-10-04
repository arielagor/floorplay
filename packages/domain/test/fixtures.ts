import type { AdServerFloor, FloorRule, Segment } from '../src/index.js'
import { MANAGED_BY } from '../src/index.js'

export function seg(key: string): Segment {
  const [device, geo, genre, demandPartner] = key.split('|') as [string, string, string, string]
  return { device: device as Segment['device'], geo, genre, demandPartner }
}

let n = 0
export function rule(key: string, floorMicros: number, over: Partial<FloorRule> = {}): FloorRule {
  n += 1
  return {
    id: `r${String(n).padStart(3, '0')}`,
    publisherId: 'northpoint',
    segment: seg(key),
    floorMicros,
    status: 'active',
    note: '',
    version: 1,
    updatedBy: 'test',
    updatedAt: '2026-10-03T00:00:00.000Z',
    ...over,
  }
}

export function floor(key: string, floorMicros: number, managedBy: string | null = MANAGED_BY): AdServerFloor {
  return { segment: seg(key), floorMicros, managedBy }
}
