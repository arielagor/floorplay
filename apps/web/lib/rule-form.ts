import {
  formatCpm,
  parseCpmToMicros,
  validateRuleInput,
  type FieldErrors,
  type RuleInput,
} from '@floorplay/domain'
import type { ApiErrorItem, Rule } from './types'

/** Form field names. The floor is typed as a CPM ("4.50") and sent as micros. */
export const RULE_FIELDS = ['device', 'geo', 'genre', 'demandPartner', 'floorCpm', 'status', 'note'] as const
export type RuleFormValues = Record<(typeof RULE_FIELDS)[number], string>

export function readRuleForm(form: FormData): RuleFormValues {
  const get = (k: string) => {
    const v = form.get(k)
    return typeof v === 'string' ? v : ''
  }
  return {
    device: get('device'),
    geo: get('geo'),
    genre: get('genre'),
    demandPartner: get('demandPartner'),
    floorCpm: get('floorCpm'),
    status: get('status') || 'active',
    note: get('note'),
  }
}

export function ruleToFormValues(rule: Rule): RuleFormValues {
  const blankIfAny = (v: string) => (v === '*' ? '' : v)
  return {
    device: rule.segment.device,
    geo: blankIfAny(rule.segment.geo),
    genre: blankIfAny(rule.segment.genre),
    demandPartner: blankIfAny(rule.segment.demandPartner),
    floorCpm: formatCpm(rule.floorMicros).slice(1),
    status: rule.status,
    note: rule.note,
  }
}

export type CheckedRule =
  | { ok: true; input: RuleInput }
  | { ok: false; errors: FieldErrors }

/**
 * The same validation the API runs (validateRuleInput from @floorplay/domain),
 * plus parsing the typed CPM. Runs in the browser for instant feedback and in
 * the server action before calling the API; the API still re-validates, since
 * it is the authority.
 */
export function checkRuleForm(values: RuleFormValues, publisherId: string): CheckedRule {
  const micros = parseCpmToMicros(values.floorCpm)
  const input: RuleInput = {
    publisherId,
    device: values.device,
    geo: values.geo,
    genre: values.genre,
    demandPartner: values.demandPartner,
    floorMicros: micros ?? Number.NaN,
    status: values.status,
    note: values.note,
  }
  const result = validateRuleInput(input)
  const errors: FieldErrors = result.ok ? {} : { ...result.errors }
  if (micros === null) {
    errors.floorMicros = 'Enter a CPM in dollars, like 4.50 (up to two decimals).'
  }
  return Object.keys(errors).length === 0 ? { ok: true, input } : { ok: false, errors }
}

/** Maps API field errors (VineJS or domain) onto form fields. Unknown fields go to the form message. */
export function apiErrorsToFields(errors: readonly ApiErrorItem[]): { fieldErrors: FieldErrors; message: string | null } {
  const known = new Set<string>(['publisherId', 'device', 'geo', 'genre', 'demandPartner', 'floorMicros', 'status', 'note'])
  const fieldErrors: FieldErrors = {}
  const loose: string[] = []
  for (const e of errors) {
    if (e.field && known.has(e.field)) fieldErrors[e.field as keyof FieldErrors] ??= e.message
    else loose.push(e.message)
  }
  return { fieldErrors, message: loose.length > 0 ? loose.join(' ') : null }
}
