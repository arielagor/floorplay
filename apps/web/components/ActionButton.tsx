'use client'

import { useActionState, type ReactNode } from 'react'
import { EMPTY_FORM_STATE, type FormState } from '@/lib/types'

export interface ActionButtonProps {
  action: (prev: FormState, form: FormData) => Promise<FormState>
  label: string
  pendingLabel: string
  hidden?: Record<string, string>
  variant?: 'primary' | 'danger'
  children?: ReactNode
}

/** A one-button form for a server action, with a pending state and an inline error. */
export function ActionButton({ action, label, pendingLabel, hidden = {}, variant = 'primary', children }: ActionButtonProps) {
  const [state, formAction, pending] = useActionState(action, EMPTY_FORM_STATE)
  return (
    <form action={formAction} className="action-button">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <button
        type="submit"
        className={variant === 'danger' ? 'button-danger' : 'button-primary'}
        disabled={pending}
        aria-disabled={pending}
      >
        {pending ? pendingLabel : label}
      </button>
      {state.message ? (
        <p role="alert" className="field-error">
          {state.message}
        </p>
      ) : null}
    </form>
  )
}
