/**
 * Kafka-shaped event interfaces.
 *
 * Producers publish a keyed message to a topic; consumers subscribe as part of
 * a consumer group. The key is the partition key (publisher id here), so all
 * events for one publisher stay ordered, as they would on a Kafka partition.
 *
 * Where Kafka plugs in: implement EventProducer with a KafkaJS / Confluent
 * producer (`producer.send({ topic, messages: [{ key, value: JSON }] })`) and
 * EventConsumer with a consumer per group (`consumer.subscribe` + `eachMessage`).
 * Nothing else changes: services only see these interfaces. For delivery that
 * survives a crash between DB commit and publish, write events to an outbox
 * table in the same transaction and relay them to Kafka; that is noted as out
 * of scope in the README.
 */
export interface EventEnvelope<T = unknown> {
  topic: string
  key: string
  type: string
  occurredAt: string
  payload: T
}

export type EventHandler = (event: EventEnvelope) => Promise<void> | void

export interface EventProducer {
  publish<T>(topic: string, key: string, type: string, payload: T): Promise<void>
}

export interface EventConsumer {
  subscribe(topic: string, groupId: string, handler: EventHandler): void
}

export const TOPICS = {
  rules: 'floorplay.rules.v1',
  plans: 'floorplay.plans.v1',
  adServer: 'floorplay.ad-server-ops.v1',
} as const

/**
 * In-memory implementation for local dev and tests. Each consumer group gets
 * every message once; a handler error is recorded and does not affect the
 * producer or other groups (Kafka semantics: consumers are decoupled).
 */
export class InMemoryEventBus implements EventProducer, EventConsumer {
  readonly published: EventEnvelope[] = []
  readonly handlerErrors: Array<{ groupId: string; error: unknown }> = []
  #subs = new Map<string, Array<{ groupId: string; handler: EventHandler }>>()

  async publish<T>(topic: string, key: string, type: string, payload: T): Promise<void> {
    const event: EventEnvelope<T> = {
      topic,
      key,
      type,
      occurredAt: new Date().toISOString(),
      payload,
    }
    this.published.push(event)
    for (const { groupId, handler } of this.#subs.get(topic) ?? []) {
      try {
        await handler(event)
      } catch (error) {
        this.handlerErrors.push({ groupId, error })
      }
    }
  }

  subscribe(topic: string, groupId: string, handler: EventHandler): void {
    const list = this.#subs.get(topic) ?? []
    list.push({ groupId, handler })
    this.#subs.set(topic, list)
  }

  reset() {
    this.published.length = 0
    this.handlerErrors.length = 0
  }
}

export const eventBus = new InMemoryEventBus()
