import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Every API error has the same body shape as VineJS validation errors:
 * `{ errors: [{ message, code, field? }] }`, so the web console has one
 * error-rendering path.
 */
export class ApiError extends Exception {
  constructor(
    status: number,
    readonly code: string,
    message: string,
    readonly field?: string,
    readonly extra?: Record<string, unknown>
  ) {
    super(message, { status, code })
  }

  async handle(error: this, ctx: HttpContext) {
    ctx.response.status(error.status).send({
      errors: [
        {
          message: error.message,
          code: error.code,
          ...(error.field ? { field: error.field } : {}),
        },
      ],
      ...(error.extra ?? {}),
    })
  }

  static notFound(what: string) {
    return new ApiError(404, 'E_NOT_FOUND', `${what} not found`)
  }

  static forbidden(message: string) {
    return new ApiError(403, 'E_FORBIDDEN', message)
  }

  static conflict(code: string, message: string, extra?: Record<string, unknown>) {
    return new ApiError(409, code, message, undefined, extra)
  }

  static unprocessable(code: string, message: string, field?: string) {
    return new ApiError(422, code, message, field)
  }
}
