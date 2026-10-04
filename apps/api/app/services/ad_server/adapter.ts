import type { AdServerFloor, Segment } from '@floorplay/domain'

/**
 * The seam to an ad server / SSP (SpringServe, FreeWheel, GAM, Magnite...).
 * Write operations must be idempotent on the platform side (set-to-value and
 * delete-if-present), which is what makes retrying them safe.
 */
export interface AdServerAdapter {
  readonly name: string
  listFloors(publisherId: string): Promise<AdServerFloor[]>
  setFloor(publisherId: string, segment: Segment, floorMicros: number): Promise<void>
  deleteFloor(publisherId: string, segment: Segment): Promise<void>
}

/** A platform call failed with an HTTP-style status. */
export class AdServerError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** From a Retry-After header, when the platform sent one. */
    readonly retryAfterMs: number | null = null
  ) {
    super(message)
    this.name = 'AdServerError'
  }
}
