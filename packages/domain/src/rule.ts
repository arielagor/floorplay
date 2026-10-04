import { MAX_FLOOR_MICROS, MIN_FLOOR_MICROS, formatCpm } from './money.js'
import { ANY, DEVICES, type Segment } from './segment.js'

export const RULE_STATUSES = ['active', 'paused'] as const
export type RuleStatus = (typeof RULE_STATUSES)[number]

/** An operator-defined floor for one publisher segment. */
export interface FloorRule {
  id: string
  publisherId: string
  segment: Segment
  floorMicros: number
  status: RuleStatus
  /** Why the operator set it. Shown next to every plan op the rule produces. */
  note: string
  /** Optimistic-concurrency counter; bumped on every update. */
  version: number
  updatedBy: string
  updatedAt: string
}

/** What an operator submits from the editor, before normalisation. */
export interface RuleInput {
  publisherId: string
  device: string
  geo: string
  genre: string
  demandPartner: string
  floorMicros: number
  status?: string
  note?: string
}

export interface NormalizedRuleInput {
  publisherId: string
  segment: Segment
  floorMicros: number
  status: RuleStatus
  note: string
}

export type FieldErrors = Partial<Record<keyof RuleInput, string>>

export type ValidationResult =
  | { ok: true; value: NormalizedRuleInput }
  | { ok: false; errors: FieldErrors }

const PUBLISHER_RE = /^[a-z0-9][a-z0-9-]{0,62}$/
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,62}$/
const GEO_RE = /^[A-Z]{2}$/
const NOTE_MAX = 280

const normDim = (v: string) => {
  const t = v.trim()
  return t === '' ? ANY : t
}

export function isValidPublisherId(id: string): boolean {
  return PUBLISHER_RE.test(id)
}

/**
 * Normalises (blank dimension means wildcard, geo upper-cased, slugs
 * lower-cased) and validates a rule. Returns every field problem at once so an
 * operator fixes the form in one pass. Shared by the web form (instant
 * feedback) and the API (the authority), so the two can never disagree.
 */
export function validateRuleInput(input: RuleInput): ValidationResult {
  const errors: FieldErrors = {}

  const publisherId = input.publisherId.trim()
  if (!isValidPublisherId(publisherId)) {
    errors.publisherId = 'Publisher id must be a lowercase slug.'
  }

  const device = normDim(input.device).toLowerCase()
  if (device !== ANY && !(DEVICES as readonly string[]).includes(device)) {
    errors.device = `Device must be one of ${DEVICES.join(', ')} or *.`
  }

  const geo = normDim(input.geo).toUpperCase()
  if (geo !== ANY && !GEO_RE.test(geo)) {
    errors.geo = 'Geo must be a two-letter country code (e.g. US) or *.'
  }

  const genre = normDim(input.genre).toLowerCase()
  if (genre !== ANY && !SLUG_RE.test(genre)) {
    errors.genre = 'Genre must be a lowercase slug (e.g. sports) or *.'
  }

  const demandPartner = normDim(input.demandPartner).toLowerCase()
  if (demandPartner !== ANY && !SLUG_RE.test(demandPartner)) {
    errors.demandPartner = 'Demand partner must be a lowercase slug (e.g. magnite) or *.'
  }

  if (!Number.isSafeInteger(input.floorMicros)) {
    errors.floorMicros = 'Floor must be a whole number of micros.'
  } else if (input.floorMicros < MIN_FLOOR_MICROS || input.floorMicros > MAX_FLOOR_MICROS) {
    errors.floorMicros = `Floor must be between ${formatCpm(MIN_FLOOR_MICROS)} and ${formatCpm(MAX_FLOOR_MICROS)} CPM.`
  }

  const status = (input.status ?? 'active').trim()
  if (!(RULE_STATUSES as readonly string[]).includes(status)) {
    errors.status = 'Status must be active or paused.'
  }

  const note = (input.note ?? '').trim()
  if (note.length > NOTE_MAX) {
    errors.note = `Note must be ${NOTE_MAX} characters or fewer.`
  }

  // A rule that is wildcard on every dimension would set one floor on all
  // inventory at once. Allowed only while paused (as a template), never active.
  if (
    status === 'active' &&
    device === ANY &&
    geo === ANY &&
    genre === ANY &&
    demandPartner === ANY
  ) {
    errors.device = 'An active rule must name at least one segment dimension.'
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors }

  const segment: Segment = { device: device as Segment['device'], geo, genre, demandPartner }
  return {
    ok: true,
    value: { publisherId, segment, floorMicros: input.floorMicros, status: status as RuleStatus, note },
  }
}
