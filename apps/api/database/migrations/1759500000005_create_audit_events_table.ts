import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Append-only record of every change: who, what, and the explanation shown to
 * the operator at the time. Written in the same transaction as the change it
 * describes, so the log cannot miss a committed change.
 */
export default class extends BaseSchema {
  protected tableName = 'audit_events'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.bigIncrements('id')
      table.string('publisher_id', 63).notNullable()
      table.string('actor', 120).notNullable()
      table.string('action', 60).notNullable()
      table.string('entity_type', 30).notNullable()
      table.string('entity_id', 160).notNullable()
      table.text('summary').notNullable()
      table.jsonb('detail').notNullable().defaultTo('{}')
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.index(['publisher_id', 'id'])
    })
    // Append-only at the database level: updates and deletes are rejected.
    this.schema.raw(`
      CREATE OR REPLACE FUNCTION audit_events_immutable() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'audit_events is append-only';
      END;
      $$ LANGUAGE plpgsql
    `)
    this.schema.raw(`
      CREATE TRIGGER audit_events_no_update_delete
        BEFORE UPDATE OR DELETE ON audit_events
        FOR EACH ROW EXECUTE FUNCTION audit_events_immutable()
    `)
  }

  async down() {
    this.schema.raw('DROP TRIGGER IF EXISTS audit_events_no_update_delete ON audit_events')
    this.schema.dropTable(this.tableName)
    this.schema.raw('DROP FUNCTION IF EXISTS audit_events_immutable()')
  }
}
