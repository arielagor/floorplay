import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * State of the SYNTHETIC ad server. Stands in for the floors that would live
 * in SpringServe / FreeWheel / GAM; only the mock adapter writes it.
 */
export default class extends BaseSchema {
  protected tableName = 'ad_server_floors'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.string('publisher_id', 63).notNullable()
      table.string('segment_key', 160).notNullable()
      table.integer('floor_micros').notNullable()
      table.string('managed_by', 40).nullable()
      table.timestamp('updated_at', { useTz: true }).notNullable()
      table.primary(['publisher_id', 'segment_key'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
