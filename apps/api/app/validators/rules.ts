import vine from '@vinejs/vine'

/**
 * VineJS checks shape and types at the HTTP boundary. Business validation
 * (segment vocabulary, floor bounds, wildcard rules) lives in
 * @floorplay/domain's validateRuleInput so the web form and the API apply the
 * exact same rules.
 */
const dims = {
  device: vine.string().trim().maxLength(16),
  geo: vine.string().trim().maxLength(2),
  genre: vine.string().trim().maxLength(63),
  demandPartner: vine.string().trim().maxLength(63),
}

export const createRuleValidator = vine.compile(
  vine.object({
    publisherId: vine.string().trim().maxLength(63),
    device: dims.device,
    geo: dims.geo.optional(),
    genre: dims.genre.optional(),
    demandPartner: dims.demandPartner.optional(),
    floorMicros: vine.number().withoutDecimals(),
    status: vine.enum(['active', 'paused'] as const).optional(),
    note: vine.string().trim().maxLength(280).optional(),
  })
)

export const updateRuleValidator = vine.compile(
  vine.object({
    /** Optimistic concurrency: the version the editor loaded. */
    expectedVersion: vine.number().withoutDecimals().positive(),
    device: dims.device.optional(),
    geo: dims.geo.optional(),
    genre: dims.genre.optional(),
    demandPartner: dims.demandPartner.optional(),
    floorMicros: vine.number().withoutDecimals().optional(),
    status: vine.enum(['active', 'paused'] as const).optional(),
    note: vine.string().trim().maxLength(280).optional(),
  })
)

export const publisherQueryValidator = vine.compile(
  vine.object({
    publisherId: vine.string().trim().maxLength(63),
  })
)
