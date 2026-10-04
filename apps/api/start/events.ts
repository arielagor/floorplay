import { TOPICS, eventBus } from '#services/events/bus'
import logger from '@adonisjs/core/services/logger'

/**
 * Consumers. In production each would be its own consumer group on Kafka:
 * this one stands in for the warehouse replication path (events -> BigQuery)
 * and only logs, so the event stream is visible while developing.
 */
for (const topic of Object.values(TOPICS)) {
  eventBus.subscribe(topic, 'warehouse-replicator', (event) => {
    logger.debug({ topic: event.topic, key: event.key, type: event.type }, 'event')
  })
}
