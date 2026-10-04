import { describeSegment, formatCpm, type PlanOp } from '@floorplay/domain'
import type { OpResult, Plan } from '@/lib/types'

const KIND_LABEL: Record<PlanOp['kind'], string> = {
  create: 'Add',
  update: 'Change',
  delete: 'Remove',
}

function money(micros: number | null) {
  return micros === null ? <span className="muted">none</span> : formatCpm(micros)
}

function change(op: PlanOp) {
  if (op.changePct === null) return <span className="muted">n/a</span>
  const sign = op.changePct > 0 ? '+' : ''
  return `${sign}${op.changePct.toFixed(1)}%`
}

function outcome(result: OpResult | undefined) {
  if (!result) return <span className="muted">pending</span>
  if (result.outcome === 'applied') {
    return result.attempts > 1 ? `applied after ${result.attempts} tries` : 'applied'
  }
  return <span className="text-danger">failed: {result.error ?? `HTTP ${result.lastStatus}`}</span>
}

/**
 * What a plan will change on the ad server and why, one row per op. Pure
 * markup, so it renders on the server and is easy to test.
 */
export function PlanDiff({ plan }: { plan: Plan }) {
  const { summary } = plan
  const results = plan.job?.results
  const caption = `${summary.creates} to add, ${summary.updates} to change, ${summary.deletes} to remove. ${
    summary.needsApproval > 0 ? `${summary.needsApproval} need approval.` : 'All inside guardrails.'
  }`

  return (
    <section aria-labelledby="diff-heading" className="plan-diff">
      <h2 id="diff-heading">What will change</h2>

      {plan.blocked ? (
        <div role="alert" className="notice notice-error">
          <p>
            <strong>This plan is blocked and cannot be applied.</strong>
          </p>
          <ul>
            {plan.blockReasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {plan.conflicts.length > 0 ? (
        <div className="conflicts">
          <h3>Rule conflicts</h3>
          <ul>
            {plan.conflicts.map((c) => (
              <li key={`${c.kind}-${c.ruleIds.join('-')}`}>{c.message}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {plan.ops.length === 0 ? (
        <p className="empty">Nothing to change. The ad server already matches your active rules.</p>
      ) : (
        <div className="table-scroll" role="region" aria-label="Planned changes table" tabIndex={0}>
          <table>
            <caption>{caption}</caption>
            <thead>
              <tr>
                <th scope="col">Action</th>
                <th scope="col">Segment</th>
                <th scope="col" className="num">
                  Now
                </th>
                <th scope="col" className="num">
                  After
                </th>
                <th scope="col" className="num">
                  Change
                </th>
                <th scope="col">Why</th>
                <th scope="col">Review</th>
                {results ? <th scope="col">Result</th> : null}
              </tr>
            </thead>
            <tbody>
              {plan.ops.map((op) => (
                <tr key={op.segmentKey} data-kind={op.kind}>
                  <td>{KIND_LABEL[op.kind]}</td>
                  <td>
                    <code title={describeSegment(op.segment)}>{op.segmentKey}</code>
                  </td>
                  <td className="num">{money(op.fromMicros)}</td>
                  <td className="num">{money(op.toMicros)}</td>
                  <td className="num">{change(op)}</td>
                  <td>{op.reason}</td>
                  <td>
                    {op.requiresApproval ? (
                      <>
                        <strong className="text-danger">Needs approval</strong>
                        <ul className="reasons">
                          {op.approvalReasons.map((r) => (
                            <li key={r}>{r}</li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <span className="muted">within guardrails</span>
                    )}
                  </td>
                  {results ? <td>{outcome(results[op.segmentKey])}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {plan.skipped.length > 0 ? (
        <div className="skipped">
          <h3>Left alone</h3>
          <ul>
            {plan.skipped.map((s) => (
              <li key={`${s.segmentKey}-${s.ruleId}`}>
                <code>{s.segmentKey}</code>: {s.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
