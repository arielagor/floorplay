/** Wildcard value for a segment dimension. */
export const ANY = '*'

export const DEVICES = ['ctv', 'mobile', 'desktop', 'tablet'] as const
export type Device = (typeof DEVICES)[number]

/**
 * The targeting key a floor applies to. Each dimension is a concrete value or
 * the wildcard. Same shape as the sibling Go service, so a rule means the same
 * thing in both.
 */
export interface Segment {
  device: Device | typeof ANY
  /** ISO 3166-1 alpha-2, upper case, or the wildcard. */
  geo: string
  /** Lowercase slug, e.g. "sports", or the wildcard. */
  genre: string
  /** Lowercase slug of the SSP / demand partner, e.g. "magnite", or the wildcard. */
  demandPartner: string
}

export const SEGMENT_DIMENSIONS = ['device', 'geo', 'genre', 'demandPartner'] as const
export type SegmentDimension = (typeof SEGMENT_DIMENSIONS)[number]

/** Stable, human-readable identity used to diff desired state against the ad server. */
export function segmentKey(s: Segment): string {
  return [s.device, s.geo, s.genre, s.demandPartner].join('|')
}

/** Inverse of segmentKey. Throws on a malformed key: keys are produced by us, never typed. */
export function parseSegmentKey(key: string): Segment {
  const parts = key.split('|')
  if (parts.length !== 4 || parts.some((p) => p.length === 0)) {
    throw new Error(`malformed segment key: ${key}`)
  }
  const [device, geo, genre, demandPartner] = parts as [string, string, string, string]
  return { device: device as Segment['device'], geo, genre, demandPartner }
}

/** Number of concrete (non-wildcard) dimensions. Higher is more specific. */
export function specificity(s: Segment): number {
  return SEGMENT_DIMENSIONS.filter((d) => s[d] !== ANY).length
}

/**
 * True when some request could match both segments, i.e. on every dimension
 * the values are equal or at least one side is the wildcard.
 */
export function segmentsOverlap(a: Segment, b: Segment): boolean {
  return SEGMENT_DIMENSIONS.every((d) => a[d] === ANY || b[d] === ANY || a[d] === b[d])
}

/** Human label for UI and audit text, e.g. "ctv / US / sports / any partner". */
export function describeSegment(s: Segment): string {
  const label = (v: string, any: string) => (v === ANY ? any : v)
  return [
    label(s.device, 'any device'),
    label(s.geo, 'any geo'),
    label(s.genre, 'any genre'),
    label(s.demandPartner, 'any partner'),
  ].join(' / ')
}
