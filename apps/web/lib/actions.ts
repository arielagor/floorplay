'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { ApiRequestError, api, publisherId } from './api'
import { describeApiError } from './errors'
import { apiErrorsToFields, checkRuleForm, readRuleForm } from './rule-form'
import type { FormState } from './types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,200}$/

const fail = (message: string, values: Record<string, string> = {}, fieldErrors = {}): FormState => ({
  ok: false,
  message,
  fieldErrors,
  values,
})

/** Create (no id) or update (id + expectedVersion) a rule. */
export async function saveRuleAction(_prev: FormState, form: FormData): Promise<FormState> {
  const values = readRuleForm(form)
  const id = String(form.get('id') ?? '')
  const expectedVersion = Number(form.get('expectedVersion') ?? Number.NaN)
  const pub = publisherId()

  const checked = checkRuleForm(values, pub)
  if (!checked.ok) return fail('Fix the highlighted fields.', values, checked.errors)

  const { input } = checked
  const body = {
    device: input.device,
    geo: input.geo,
    genre: input.genre,
    demandPartner: input.demandPartner,
    floorMicros: input.floorMicros,
    status: input.status,
    note: input.note,
  }

  try {
    if (id) {
      if (!UUID.test(id) || !Number.isSafeInteger(expectedVersion)) return fail('This form is out of date. Reload the page.')
      await api.updateRule(id, { ...body, expectedVersion })
    } else {
      await api.createRule({ publisherId: pub, ...body })
    }
  } catch (error) {
    if (!(error instanceof ApiRequestError)) throw error
    if (error.status === 422) {
      const { fieldErrors, message } = apiErrorsToFields(error.errors)
      return fail(message ?? 'Fix the highlighted fields.', values, fieldErrors)
    }
    return fail(describeApiError(error), values)
  }

  revalidatePath('/rules')
  redirect(`/rules?saved=${id ? 'updated' : 'created'}`)
}

export async function deleteRuleAction(_prev: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get('id') ?? '')
  if (!UUID.test(id)) return fail('Unknown rule.')
  try {
    await api.deleteRule(id)
  } catch (error) {
    if (!(error instanceof ApiRequestError)) throw error
    return fail(describeApiError(error))
  }
  revalidatePath('/rules')
  redirect('/rules?saved=deleted')
}

/** Computes a plan (a preview: it changes nothing) and opens it. */
export async function createPlanAction(_prev: FormState, _form: FormData): Promise<FormState> {
  let planId: string
  try {
    planId = (await api.createPlan(publisherId())).id
  } catch (error) {
    if (!(error instanceof ApiRequestError)) throw error
    return fail(describeApiError(error))
  }
  revalidatePath('/plans')
  redirect(`/plans/${planId}`)
}

/**
 * Queues a plan. The idempotency key is minted when the page renders, so a
 * double click or a retried submit of the same form replays the same job
 * instead of queueing a second one.
 */
export async function applyPlanAction(_prev: FormState, form: FormData): Promise<FormState> {
  const planId = String(form.get('planId') ?? '')
  const key = String(form.get('idempotencyKey') ?? '')
  const approveRisky = form.get('approveRisky') === 'on'
  if (!UUID.test(planId) || !IDEMPOTENCY_KEY.test(key)) return fail('This form is out of date. Reload the page.')

  try {
    await api.applyPlan(planId, key, approveRisky)
  } catch (error) {
    if (!(error instanceof ApiRequestError)) throw error
    return fail(describeApiError(error))
  }
  revalidatePath(`/plans/${planId}`)
  redirect(`/plans/${planId}?queued=1`)
}
