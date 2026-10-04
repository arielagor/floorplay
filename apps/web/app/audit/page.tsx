import type { Metadata } from 'next'
import Link from 'next/link'
import { api, publisherId } from '@/lib/api'
import { formatWhen } from '@/lib/format'

export const metadata: Metadata = { title: 'Audit log' }

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const raw = typeof sp.before === 'string' ? Number(sp.before) : undefined
  const before = raw !== undefined && Number.isSafeInteger(raw) && raw > 0 ? raw : undefined
  const { data: events, nextBefore } = await api.listAudit(publisherId(), before)

  return (
    <>
      <h1>Audit log</h1>
      <p className="hint">
        Every rule change, plan and ad-server write, newest first. Written in the same transaction as the change,
        and the table refuses updates and deletes.
      </p>

      {events.length === 0 ? (
        <section className="empty-state">
          <h2>{before ? 'No older events' : 'Nothing recorded yet'}</h2>
          <p>Changes to rules and plans appear here as they happen.</p>
          {before ? <Link href="/audit">Back to latest</Link> : null}
        </section>
      ) : (
        <>
          <ol className="audit-list">
            {events.map((e) => (
              <li key={e.id}>
                <div className="audit-meta">
                  <time dateTime={e.createdAt}>{formatWhen(e.createdAt)}</time>
                  <span>{e.actor}</span>
                  <code>{e.action}</code>
                </div>
                <p>{e.summary}</p>
              </li>
            ))}
          </ol>
          <nav aria-label="Audit pages" className="pager">
            {before ? <Link href="/audit">Latest</Link> : null}
            {nextBefore ? <Link href={`/audit?before=${nextBefore}`}>Older events</Link> : null}
          </nav>
        </>
      )}
    </>
  )
}
