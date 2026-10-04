export interface BackoffPolicy {
  /** First retry waits up to this long. */
  baseMs: number
  /** No single wait exceeds this. */
  capMs: number
  /** Total attempts including the first one. */
  maxAttempts: number
}

export const DEFAULT_BACKOFF: BackoffPolicy = { baseMs: 200, capMs: 10_000, maxAttempts: 5 }

/**
 * "Full jitter" exponential backoff: wait a uniform random time in
 * [0, min(cap, base * 2^(attempt-1))]. Spreads retries from many workers so a
 * throttled ad server is not hit by a synchronised wave.
 *
 * `attempt` is the attempt that just failed, starting at 1. `random` is
 * injectable so tests are deterministic.
 */
export function backoffDelayMs(
  attempt: number,
  policy: BackoffPolicy = DEFAULT_BACKOFF,
  random: () => number = Math.random,
): number {
  const exp = Math.min(policy.capMs, policy.baseMs * 2 ** Math.max(0, attempt - 1))
  return Math.floor(random() * exp)
}

/**
 * Delay before the next attempt. A server-supplied Retry-After (429/503)
 * wins when present, but is still capped so a hostile header cannot park a
 * worker for an hour.
 */
export function nextDelayMs(
  attempt: number,
  retryAfterMs: number | null,
  policy: BackoffPolicy = DEFAULT_BACKOFF,
  random: () => number = Math.random,
): number {
  if (retryAfterMs !== null && retryAfterMs >= 0) return Math.min(retryAfterMs, policy.capMs)
  return backoffDelayMs(attempt, policy, random)
}

/** 429 and 5xx are worth retrying; other 4xx mean the request itself is wrong. */
export function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599)
}

export type OpOutcome = 'applied' | 'failed'
export type ApplyStatus = 'applied' | 'partially_applied' | 'failed'

/** Rolls per-op outcomes up into the plan's final status. */
export function summarizeOutcomes(outcomes: readonly OpOutcome[]): ApplyStatus {
  const applied = outcomes.filter((o) => o === 'applied').length
  if (applied === outcomes.length) return 'applied'
  if (applied === 0) return 'failed'
  return 'partially_applied'
}
