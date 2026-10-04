import { DEVICES, SEGMENT_DIMENSIONS, formatCpm, type SegmentDimension } from '@floorplay/domain'
import type { Metadata } from 'next'
import Link from 'next/link'
import { ActionButton } from '@/components/ActionButton'
import { createPlanAction } from '@/lib/actions'
import { api, publisherId } from '@/lib/api'
import { dimensionValues, filterRules, liveFloorFor, parseFilter } from '@/lib/filters'

export const metadata: Metadata = { title: 'Rules' }

const LABEL: Record<SegmentDimension, string> = {
  device: 'Device',
  geo: 'Geo',
  genre: 'Genre',
  demandPartner: 'Demand partner',
}

const SAVED: Record<string, string> = {
  created: 'Rule created. Preview a plan to see what it changes on the ad server.',
  updated: 'Rule saved. Preview a plan to see what it changes on the ad server.',
  deleted: 'Rule deleted. The next plan removes its floor if this service set it.',
}

const show = (v: string) => (v === '*' ? <span className="muted">any</span> : v)

export default async function RulesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const pub = publisherId()
  const [rules, floors] = await Promise.all([api.listRules(pub), api.listFloors(pub)])

  const filter = parseFilter(params)
  const visible = filterRules(rules, filter)
  const options = dimensionValues(rules)
  options.device = [...DEVICES]
  const filtered = Object.keys(filter).length > 0
  const saved = typeof params.saved === 'string' ? SAVED[params.saved] : undefined

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Floor rules</h1>
          <p className="hint">
            Publisher <code>{pub}</code>. Rules are your intent; nothing reaches the ad server until you preview
            and apply a plan.
          </p>
        </div>
        <div className="page-actions">
          <Link href="/rules/new" className="button-secondary">
            New rule
          </Link>
          <ActionButton action={createPlanAction} label="Preview plan" pendingLabel="Computing..." />
        </div>
      </div>

      {saved ? (
        <p role="status" className="notice notice-ok">
          {saved}
        </p>
      ) : null}

      <form method="get" className="filters" aria-label="Filter rules by segment">
        {SEGMENT_DIMENSIONS.map((d) => (
          <div className="field" key={d}>
            <label htmlFor={`f-${d}`}>{LABEL[d]}</label>
            <select id={`f-${d}`} name={d} defaultValue={filter[d] ?? ''}>
              <option value="">All</option>
              {options[d].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        ))}
        <div className="field">
          <label htmlFor="f-status">Status</label>
          <select id="f-status" name="status" defaultValue={filter.status ?? ''}>
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
          </select>
        </div>
        <div className="filter-actions">
          <button type="submit" className="button-secondary">
            Filter
          </button>
          {filtered ? <Link href="/rules">Clear</Link> : null}
        </div>
      </form>

      {rules.length === 0 ? (
        <section className="empty-state">
          <h2>No rules yet</h2>
          <p>Add a rule for a segment, such as CTV in the US for sports, then preview what it changes.</p>
          <Link href="/rules/new" className="button-primary">
            Create the first rule
          </Link>
        </section>
      ) : visible.length === 0 ? (
        <section className="empty-state">
          <h2>No rules match these filters</h2>
          <p>A filter also shows rules that apply to any value of that dimension.</p>
          <Link href="/rules">Clear filters</Link>
        </section>
      ) : (
        <div className="table-scroll" role="region" aria-label="Rules" tabIndex={0}>
          <table>
            <caption>
              {visible.length} of {rules.length} rules
              {filtered ? ' (filtered; rules for any value are included)' : ''}
            </caption>
            <thead>
              <tr>
                {SEGMENT_DIMENSIONS.map((d) => (
                  <th key={d} scope="col">
                    {LABEL[d]}
                  </th>
                ))}
                <th scope="col" className="num">
                  Floor
                </th>
                <th scope="col" className="num">
                  On ad server
                </th>
                <th scope="col">Status</th>
                <th scope="col">Why</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const live = liveFloorFor(r, floors)
                return (
                  <tr key={r.id}>
                    {SEGMENT_DIMENSIONS.map((d) => (
                      <td key={d}>{show(r.segment[d])}</td>
                    ))}
                    <td className="num">{formatCpm(r.floorMicros)}</td>
                    <td className="num">
                      {live ? formatCpm(live.floorMicros) : <span className="muted">not set</span>}
                      {live && live.managedBy === null ? <span className="muted"> (set by hand)</span> : null}
                    </td>
                    <td>{r.status === 'active' ? 'Active' : <span className="muted">Paused</span>}</td>
                    <td className="note">{r.note || <span className="muted">no note</span>}</td>
                    <td>
                      <Link href={`/rules/${r.id}/edit`} aria-label={`Edit rule for ${r.segment.device}/${r.segment.geo}/${r.segment.genre}/${r.segment.demandPartner}`}>
                        Edit
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
