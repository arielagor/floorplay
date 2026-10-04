'use client'

import { DEVICES, type FieldErrors } from '@floorplay/domain'
import Link from 'next/link'
import { useActionState, useEffect, useRef, useState, type FormEvent } from 'react'
import { checkRuleForm, type RuleFormValues } from '@/lib/rule-form'
import { EMPTY_FORM_STATE, type FormState } from '@/lib/types'

type Action = (prev: FormState, form: FormData) => Promise<FormState>

export interface RuleFormProps {
  action: Action
  publisherId: string
  initial: RuleFormValues
  /** Present when editing: the rule id and the version the editor loaded. */
  rule?: { id: string; version: number }
}

const NOTE_MAX = 280

function focusFirstError(form: HTMLFormElement | null, errs: FieldErrors) {
  const first = ORDER.find(([key]) => errs[key])
  if (first) form?.querySelector<HTMLElement>(`#${first[1]}`)?.focus()
}

/** Field order for focusing the first error. floorMicros errors belong to the CPM input. */
const ORDER: Array<[keyof FieldErrors, string]> = [
  ['device', 'device'],
  ['geo', 'geo'],
  ['genre', 'genre'],
  ['demandPartner', 'demandPartner'],
  ['floorMicros', 'floorCpm'],
  ['status', 'status-active'],
  ['note', 'note'],
]

export function RuleForm({ action, publisherId, initial, rule }: RuleFormProps) {
  const [state, formAction, pending] = useActionState(action, EMPTY_FORM_STATE)
  const [values, setValues] = useState<RuleFormValues>(initial)
  const [clientErrors, setClientErrors] = useState<FieldErrors | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  // Client errors win until the next server round trip replaces them.
  const errors: FieldErrors = clientErrors ?? state.fieldErrors
  const message = clientErrors ? 'Fix the highlighted fields.' : state.message

  // After the server rejects a submit, move focus to the first bad field.
  useEffect(() => {
    focusFirstError(formRef.current, state.fieldErrors)
  }, [state])

  const set = (field: keyof RuleFormValues) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [field]: e.target.value }))
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    const checked = checkRuleForm(values, publisherId)
    if (!checked.ok) {
      e.preventDefault()
      setClientErrors(checked.errors)
      focusFirstError(formRef.current, checked.errors)
      return
    }
    setClientErrors(null)
  }

  const describedBy = (id: string, err: keyof FieldErrors, hint = true) =>
    [hint ? `${id}-hint` : null, errors[err] ? `${id}-error` : null].filter(Boolean).join(' ') || undefined

  const fieldError = (id: string, err: keyof FieldErrors) =>
    errors[err] ? (
      <p id={`${id}-error`} className="field-error">
        {errors[err]}
      </p>
    ) : null

  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate className="rule-form">
      {rule ? (
        <>
          <input type="hidden" name="id" value={rule.id} />
          <input type="hidden" name="expectedVersion" value={rule.version} />
        </>
      ) : null}

      {message ? (
        <div role="alert" className="notice notice-error">
          {message}
        </div>
      ) : null}

      <fieldset className="segment-fields">
        <legend>Segment</legend>
        <p className="hint" id="segment-hint">
          Leave a dimension blank to match any value. A rule needs at least one concrete dimension.
        </p>

        <div className="field">
          <label htmlFor="device">Device</label>
          <select
            id="device"
            name="device"
            value={values.device}
            onChange={set('device')}
            aria-invalid={errors.device ? true : undefined}
            aria-describedby={describedBy('device', 'device', false)}
          >
            <option value="*">Any device</option>
            {DEVICES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          {fieldError('device', 'device')}
        </div>

        <div className="field">
          <label htmlFor="geo">Geo</label>
          <input
            id="geo"
            name="geo"
            value={values.geo}
            onChange={set('geo')}
            maxLength={2}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={errors.geo ? true : undefined}
            aria-describedby={describedBy('geo', 'geo')}
          />
          <p className="hint" id="geo-hint">
            Two-letter country code, e.g. US.
          </p>
          {fieldError('geo', 'geo')}
        </div>

        <div className="field">
          <label htmlFor="genre">Genre</label>
          <input
            id="genre"
            name="genre"
            value={values.genre}
            onChange={set('genre')}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={errors.genre ? true : undefined}
            aria-describedby={describedBy('genre', 'genre')}
          />
          <p className="hint" id="genre-hint">
            e.g. sports, news.
          </p>
          {fieldError('genre', 'genre')}
        </div>

        <div className="field">
          <label htmlFor="demandPartner">Demand partner</label>
          <input
            id="demandPartner"
            name="demandPartner"
            value={values.demandPartner}
            onChange={set('demandPartner')}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={errors.demandPartner ? true : undefined}
            aria-describedby={describedBy('demandPartner', 'demandPartner')}
          />
          <p className="hint" id="demandPartner-hint">
            SSP slug, e.g. magnite.
          </p>
          {fieldError('demandPartner', 'demandPartner')}
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor="floorCpm">Floor (CPM, USD)</label>
        <div className="money-input">
          <span aria-hidden="true">$</span>
          <input
            id="floorCpm"
            name="floorCpm"
            value={values.floorCpm}
            onChange={set('floorCpm')}
            inputMode="decimal"
            autoComplete="off"
            required
            aria-invalid={errors.floorMicros ? true : undefined}
            aria-describedby={describedBy('floorCpm', 'floorMicros')}
          />
        </div>
        <p className="hint" id="floorCpm-hint">
          Between $0.01 and $500.00. Plans flag a cut of more than 20% for approval.
        </p>
        {fieldError('floorCpm', 'floorMicros')}
      </div>

      <fieldset
        className="field"
        aria-invalid={errors.status ? true : undefined}
        aria-describedby={errors.status ? 'status-error' : undefined}
      >
        <legend>Status</legend>
        <label className="choice">
          <input
            type="radio"
            id="status-active"
            name="status"
            value="active"
            checked={values.status === 'active'}
            onChange={set('status')}
          />
          Active
        </label>
        <label className="choice">
          <input type="radio" name="status" value="paused" checked={values.status === 'paused'} onChange={set('status')} />
          Paused (kept, but not sent to the ad server)
        </label>
        {fieldError('status', 'status')}
      </fieldset>

      <div className="field">
        <label htmlFor="note">Why (shown in plans and the audit log)</label>
        <textarea
          id="note"
          name="note"
          rows={3}
          value={values.note}
          onChange={set('note')}
          maxLength={NOTE_MAX}
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={describedBy('note', 'note')}
        />
        <p className="hint" id="note-hint">
          {values.note.length}/{NOTE_MAX}
        </p>
        {fieldError('note', 'note')}
      </div>

      <div className="actions">
        <button type="submit" className="button-primary" disabled={pending} aria-disabled={pending}>
          {pending ? 'Saving...' : rule ? 'Save changes' : 'Create rule'}
        </button>
        <Link href="/rules">Cancel</Link>
      </div>
    </form>
  )
}
