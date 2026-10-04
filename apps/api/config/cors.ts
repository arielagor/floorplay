import env from '#start/env'
import { defineConfig } from '@adonisjs/cors'

/**
 * The web console calls this API from its server (server components and
 * server actions), not from the browser, so CORS stays closed except for the
 * one configured origin, and credentials are never sent cross-origin.
 */
const corsConfig = defineConfig({
  enabled: true,
  origin: env.get('WEB_ORIGIN') ? [env.get('WEB_ORIGIN')!] : [],
  methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'],
  headers: true,
  exposeHeaders: ['Idempotent-Replayed', 'Location'],
  credentials: false,
  maxAge: 90,
})

export default corsConfig
