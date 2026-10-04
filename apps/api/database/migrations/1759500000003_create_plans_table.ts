import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'plans'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      table.string('publisher_id', 63).notNullable()
      table.string('status', 24).notNullable().defaultTo('pending')
      table.jsonb('ops').notNullable()
      table.jsonb('skipped').notNullable()
      table.jsonb('conflicts').notNullable()
      table.jsonb('summary').notNullable()
      table.boolean('blocked').notNullable()
      table.jsonb('block_reasons').notNullable()
      table.string('base_fingerprint', 32).notNullable()
      table.string('created_by', 120).notNullable()
      table.string('approved_by', 120).nullable()
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.timestamp('updated_at', { useTz: true }).notNullable()
      table.index(['publisher_id', 'created_at'])
    })
    this.schema.raw(`
      ALTER TABLE plans ADD CONSTRAINT plans_status_valid CHECK (status IN
        ('pending', 'applying', 'applied', 'partially_applied', 'failed', 'stale'))
    `)
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
