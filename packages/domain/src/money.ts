/**
 * Floors are held as integer micros of the currency unit (a $1.00 CPM is
 * 1_000_000) so arithmetic on them never touches floating point.
 */
export const MICROS_PER_UNIT = 1_000_000

/** $0.01 CPM. Anything lower is a typo, not a strategy. */
export const MIN_FLOOR_MICROS = 10_000

/** $500.00 CPM. A sanity ceiling, not a business rule. */
export const MAX_FLOOR_MICROS = 500_000_000

const CPM_PATTERN = /^\d{1,3}(\.\d{1,2})?$/

/**
 * Parses an operator-typed CPM ("4.5", "12.25") into micros. Returns null for
 * anything that is not a plain non-negative decimal with at most two places,
 * so "1e3", "-2" and "4.555" are rejected rather than silently rounded.
 */
export function parseCpmToMicros(input: string): number | null {
  const trimmed = input.trim()
  if (!CPM_PATTERN.test(trimmed)) return null
  const [whole, frac = ''] = trimmed.split('.')
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  return cents * (MICROS_PER_UNIT / 100)
}

/** Formats micros as a dollar CPM with two decimals, e.g. 4500000 -> "$4.50". */
export function formatCpm(micros: number): string {
  const cents = Math.round(micros / (MICROS_PER_UNIT / 100))
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  return `${sign}$${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

/**
 * Percentage change from `from` to `to`, rounded to one decimal place.
 * A change from zero is reported as +100% so it never divides by zero.
 */
export function percentChange(from: number, to: number): number {
  if (from === 0) return to === 0 ? 0 : 100
  return Math.round(((to - from) / from) * 1000) / 10
}
