import { ApplyWorker } from '#services/apply_worker'
import env from '#start/env'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'

if (env.get('WORKER_ENABLED')) {
  const worker = new ApplyWorker()
  const pollMs = env.get('WORKER_POLL_MS') ?? 1000
  app.ready(() => {
    worker.start(pollMs, (error) => logger.error({ err: error }, 'apply worker poll failed'))
    logger.info({ pollMs }, 'apply worker started')
  })
  app.terminating(() => worker.stop())
}
