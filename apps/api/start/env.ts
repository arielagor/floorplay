import { Env } from '@adonisjs/core/env'

/**
 * Every variable the API reads is declared and validated here, so a missing
 * or malformed value fails at boot instead of at the first request.
 */
export default await Env.create(new URL('../', import.meta.url), {
  NODE_ENV: Env.schema.enum(['development', 'production', 'test'] as const),
  PORT: Env.schema.number(),
  APP_KEY: Env.schema.string(),
  APP_NAME: Env.schema.string.optional(),
  HOST: Env.schema.string({ format: 'host' }),
  LOG_LEVEL: Env.schema.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),

  DB_HOST: Env.schema.string({ format: 'host' }),
  DB_PORT: Env.schema.number(),
  DB_USER: Env.schema.string(),
  DB_PASSWORD: Env.schema.string.optional(),
  DB_DATABASE: Env.schema.string(),

  /**
   * JSON array of token grants: [{ name, sha256, scopes, publishers }].
   * Only SHA-256 digests of tokens are configured, never the tokens.
   */
  API_TOKEN_GRANTS: Env.schema.string(),

  /** Origin of the web console allowed by CORS. */
  WEB_ORIGIN: Env.schema.string.optional(),

  /** Run the apply worker inside the web process. */
  WORKER_ENABLED: Env.schema.boolean.optional(),
  WORKER_POLL_MS: Env.schema.number.optional(),

  /** Probability (0..1) that a mock ad-server call fails with 429 or 503. */
  MOCK_AD_SERVER_FAULT_RATE: Env.schema.number.optional(),
})
