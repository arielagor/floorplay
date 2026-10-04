import type { Metadata } from 'next'
import Link from 'next/link'
import { ActionButton } from '@/components/ActionButton'
import { createPlanAction } from '@/lib/actions'
import { api, publisherId } from '@/lib/api'
import { formatWhen, planStatusLabel } from '@/lib/format'

export const metadata: Metadata = { title: 'Plans' }

export default async function PlansPage() {
  const plans = await api.listPlans(publisherId())

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Plans</h1>
          <p className="hint">Each plan is a reviewed diff between your rules and the ad server at one moment.</p>
        </div>
        <div className="page-actions">
          <ActionButton action={createPlanAction} label="Preview plan" pendingLabel="Computing..." />
        </div>
      </div>

      {plans.length === 0 ? (
        <section className="empty-state">
          <h2>No plans yet</h2>
          <p>Preview a plan to see what your rules would change. Previewing changes nothing.</p>
        </section>
      ) : (
        <div className="table-scroll" role="region" aria-label="Plans" tabIndex={0}>
          <table>
            <caption>Latest {plans.length} plans, newest first</caption>
            <thead>
              <tr>
                <th scope="col">Created</th>
                <th scope="col">By</th>
                <th scope="col">Status</th>
                <th scope="col">Changes</th>
                <th scope="col">
                  <span className="visually-hidden">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id}>
                  <td>{formatWhen(p.createdAt)}</td>
                  <td>{p.createdBy}</td>
                  <td>{p.blocked ? <span className="text-danger">Blocked</span> : planStatusLabel(p.status)}</td>
                  <td>
                    {p.ops.length} ({p.summary.needsApproval} need approval)
                  </td>
                  <td>
                    <Link href={`/plans/${p.id}`}>Open</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
