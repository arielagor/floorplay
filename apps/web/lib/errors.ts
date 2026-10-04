import type { ApiErrorItem } from './types'

interface ErrorLike {
  status: number
  errors: readonly ApiErrorItem[]
  body?: Record<string, unknown>
}

/**
 * Turns an API error into a sentence an operator can act on. The API's own
 * message is kept where it is already specific; codes that need a next step
 * get one.
 */
export function describeApiError(error: ErrorLike): string {
  const first = error.errors[0]
  const apiMessage = first?.message ?? `Request failed (${error.status}).`
  switch (first?.code) {
    case 'E_VERSION_CONFLICT': {
      const current = error.body?.current as { version?: number; updatedBy?: string } | undefined
      const who = current?.updatedBy ? ` by ${current.updatedBy}` : ''
      return `Someone else changed this rule${who} since you opened it (now version ${current?.version ?? '?'}). Reload to see their change, then edit again.`
    }
    case 'E_DUPLICATE_RULE':
      return 'An active rule already covers exactly this segment. Edit that rule, or save this one as paused.'
    case 'E_PLAN_STALE':
      return 'The ad server changed after this plan was computed, so it was not applied. Preview a new plan.'
    case 'E_PLAN_BLOCKED':
      return `${apiMessage} Resolve the conflicts, then preview a new plan.`
    case 'E_APPROVAL_REQUIRED':
      return 'Some changes exceed the guardrails. Tick the approval box to confirm you have reviewed them.'
    default:
      break
  }
  if (error.status === 401) return 'The console is not authorised against the API. Check API_TOKEN.'
  if (error.status === 403) return `Not allowed with this console's token: ${apiMessage}`
  if (error.status === 404) return 'Not found. It may have been deleted.'
  return apiMessage
}
