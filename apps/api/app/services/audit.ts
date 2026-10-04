import AuditEvent from '#models/audit_event'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'

export interface AuditEntry {
  publisherId: string
  actor: string
  action: string
  entityType: 'rule' | 'plan' | 'apply_job' | 'ad_server_floor'
  entityId: string
  summary: string
  detail?: Record<string, unknown>
}

/**
 * Records an audit event inside the caller's transaction. Passing the
 * transaction is required on purpose: an audit row must commit or roll back
 * with the change it describes.
 */
export async function audit(
  trx: TransactionClientContract,
  entry: AuditEntry
): Promise<AuditEvent> {
  return AuditEvent.create({ ...entry, detail: entry.detail ?? {} }, { client: trx })
}
