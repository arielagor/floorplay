import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Durable job queue for applying plans. Workers claim rows with
 * FOR UPDATE SKIP LOCKED, so several workers can run without double-applying.
 */
export default class extends BaseSchema {
  protected tableName = 'apply_jobs'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      table.uuid('plan_id').notNullable().references('id').inTable('plans').onDelete('CASCADE')
      table.string('principal', 120).notNullable()
      table.string('idempotency_key', 200).notNullable()
      table.string('request_hash', 64).notNullable()
      table.string('status', 16).notNullable().defaultTo('queued')
      table.integer('attempts').notNullable().defaultTo(0)
      table.integer('max_attempts').notNullable().defaultTo(5)
      table.timestamp('next_run_at', { useTz: true }).notNullable()
      table.timestamp('locked_at', { useTz: true }).nullable()
      table.text('last_error').nullable()
      table.jsonb('results').notNullable().defaultTo('{}')
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.timestamp('updated_at', { useTz: true }).notNullable()

      // A key is scoped to the caller: two callers can never collide.
      table.unique(['principal', 'idempotency_key'])
      // A plan is applied at most once, whatever key the caller sends.
      table.unique(['plan_id'])
      table.index(['status', 'next_run_at'])
    })
    this.schema.raw(`
      ALTER TABLE apply_jobs ADD CONSTRAINT apply_jobs_status_valid CHECK (status IN
        ('queued', 'running', 'done', 'dead'))
    `)
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
