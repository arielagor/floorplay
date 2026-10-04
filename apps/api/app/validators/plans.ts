import vine from '@vinejs/vine'

export const createPlanValidator = vine.compile(
  vine.object({
    publisherId: vine.string().trim().maxLength(63),
  })
)

export const applyPlanValidator = vine.compile(
  vine.object({
    /** The caller confirms it has reviewed the ops that exceed guardrails. */
    approveRisky: vine.boolean().optional(),
  })
)

/** Clients generate keys (UUIDs, ULIDs); restrict to a safe alphabet and length. */
export const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,200}$/
