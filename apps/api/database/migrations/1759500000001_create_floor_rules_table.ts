import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'floor_rules'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      table.string('publisher_id', 63).notNullable()
      table.string('device', 16).notNullable()
      table.string('geo', 2).notNullable()
      table.string('genre', 63).notNullable()
      table.string('demand_partner', 63).notNullable()
      table.string('segment_key', 160).notNullable()
      table.integer('floor_micros').notNullable()
      table.string('status', 16).notNullable().defaultTo('active')
      table.string('note', 280).notNullable().defaultTo('')
      table.integer('version').notNullable().defaultTo(1)
      table.string('updated_by', 120).notNullable()
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.timestamp('updated_at', { useTz: true }).notNullable()
      table.index(['publisher_id', 'status'])
    })

    // The database, not just the app, refuses two active rules for one segment
    // (the domain's "duplicate" conflict), and floors outside the sane range.
    this.schema.raw(`
      CREATE UNIQUE INDEX floor_rules_one_active_per_segment
        ON floor_rules (publisher_id, segment_key) WHERE status = 'active'
    `)
    this.schema.raw(`
      ALTER TABLE floor_rules
        ADD CONSTRAINT floor_rules_floor_range CHECK (floor_micros BETWEEN 10000 AND 500000000),
        ADD CONSTRAINT floor_rules_status_valid CHECK (status IN ('active', 'paused'))
    `)
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
