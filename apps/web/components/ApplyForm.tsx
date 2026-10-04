'use client'

import { useActionState } from 'react'
import { EMPTY_FORM_STATE, type FormState } from '@/lib/types'

export interface ApplyFormProps {
  action: (prev: FormState, form: FormData) => Promise<FormState>
  planId: string
  /** Minted on the server when the page renders; resubmitting this form reuses it. */
  idempotencyKey: string
  opCount: number
  riskyCount: number
}

export function ApplyForm({ action, planId, idempotencyKey, opCount, riskyCount }: ApplyFormProps) {
  const [state, formAction, pending] = useActionState(action, EMPTY_FORM_STATE)

  return (
    <form action={formAction} className="apply-form" aria-labelledby="apply-heading">
      <h2 id="apply-heading">Apply to the ad server</h2>
      <input type="hidden" name="planId" value={planId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

      {state.message ? (
        <div role="alert" className="notice notice-error">
          {state.message}
        </div>
      ) : null}

      {riskyCount > 0 ? (
        <div className="field">
          <label className="choice">
            <input type="checkbox" name="approveRisky" required aria-describedby="approve-hint" />
            I have reviewed the {riskyCount} {riskyCount === 1 ? 'change' : 'changes'} marked
            &ldquo;Needs approval&rdquo; and approve {riskyCount === 1 ? 'it' : 'them'}.
          </label>
          <p className="hint" id="approve-hint">
            Approving needs a token with the plans:approve scope. Your name is recorded on the plan and in the
            audit log.
          </p>
        </div>
      ) : null}

      <p className="hint">
        Changes are applied in the background with retries. Submitting twice queues one job, not two.
      </p>
      <button type="submit" className="button-primary" disabled={pending} aria-disabled={pending}>
        {pending ? 'Queuing...' : `Apply ${opCount} ${opCount === 1 ? 'change' : 'changes'}`}
      </button>
    </form>
  )
}
