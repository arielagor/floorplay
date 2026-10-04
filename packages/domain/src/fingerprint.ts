import type { AdServerFloor } from './plan.js'
import { segmentKey } from './segment.js'

/**
 * 64-bit FNV-1a (as two 32-bit lanes with different offsets) over a canonical,
 * sorted serialisation of the ad-server state. Pure JS so the same function
 * runs in the browser, the API and the tests.
 *
 * Used for stale-plan detection, not security: a plan records the fingerprint
 * of the state it was computed against, and apply refuses if the live state
 * no longer matches.
 */
export function fingerprintFloors(floors: readonly AdServerFloor[]): string {
  const canonical = floors
    .map((f) => `${segmentKey(f.segment)}=${f.floorMicros}@${f.managedBy ?? ''}`)
    .sort()
    .join('\n')
  return lane(canonical, 0x811c9dc5) + lane(canonical, 0x050c5d1f)
}

function lane(text: string, offset: number): string {
  let h = offset >>> 0
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}
