import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { floor, plan, rule } from '@/test/fixtures'
import { PlanDiff } from './PlanDiff'

describe('PlanDiff', () => {
  it('shows one row per op with before, after, change, reason and review status', () => {
    const p = plan(
      [
        rule('ctv|US|news|*', 4_400_000, { note: 'Election demand' }),
        rule('ctv|US|sports|*', 3_000_000),
        rule('ctv|CA|*|*', 2_500_000),
      ],
      [floor('ctv|US|news|*', 4_000_000), floor('ctv|US|sports|*', 5_000_000), floor('ctv|CA|*|*', 2_000_000, null)]
    )
    render(<PlanDiff plan={p} />)

    const table = screen.getByRole('table')
    expect(within(table).getByText(/0 to add, 2 to change, 0 to remove\. 1 need approval\./)).toBeInTheDocument()

    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)

    const news = rows.find((r) => r.textContent?.includes('ctv|US|news|*'))!
    expect(within(news).getByText('$4.00')).toBeInTheDocument()
    expect(within(news).getByText('$4.40')).toBeInTheDocument()
    expect(within(news).getByText('+10.0%')).toBeInTheDocument()
    expect(news).toHaveTextContent('Election demand')
    expect(news).toHaveTextContent('within guardrails')

    const sports = rows.find((r) => r.textContent?.includes('ctv|US|sports|*'))!
    expect(within(sports).getByText('-40.0%')).toBeInTheDocument()
    expect(within(sports).getByText('Needs approval')).toBeInTheDocument()
    expect(sports).toHaveTextContent(/20%/)

    // The hand-set floor is listed as left alone, not changed.
    expect(screen.getByRole('heading', { name: 'Left alone' })).toBeInTheDocument()
    expect(screen.getByText(/set by hand/)).toBeInTheDocument()
  })

  it('makes the table region keyboard-scrollable on narrow screens', () => {
    render(<PlanDiff plan={plan([rule('ctv|US|*|*', 1_000_000)], [])} />)
    // Distinct names: the section and the scroll container are both regions.
    expect(screen.getByRole('region', { name: 'What will change' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Planned changes table' })).toHaveAttribute('tabindex', '0')
  })

  it('announces a blocked plan with its reasons and the conflicts', () => {
    const p = plan([rule('ctv|US|*|*', 4_000_000), rule('ctv|*|sports|*', 5_000_000)], [])
    render(<PlanDiff plan={p} />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('blocked and cannot be applied')
    expect(screen.getByRole('heading', { name: 'Rule conflicts' })).toBeInTheDocument()
  })

  it('says so plainly when there is nothing to change', () => {
    render(<PlanDiff plan={plan([rule('ctv|US|*|*', 1_000_000)], [floor('ctv|US|*|*', 1_000_000)])} />)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByText(/already matches your active rules/)).toBeInTheDocument()
  })

  it('adds a result column once a job has run, including failures', () => {
    const p = plan(
      [rule('ctv|US|news|*', 4_400_000), rule('ctv|US|sports|*', 6_000_000)],
      [floor('ctv|US|news|*', 4_000_000)]
    )
    p.job = {
      id: 'j1',
      planId: p.id,
      status: 'done',
      attempts: 1,
      maxAttempts: 5,
      lastError: null,
      results: {
        'ctv|US|news|*': { outcome: 'applied', attempts: 3, lastStatus: 200, error: null, delaysMs: [50, 100] },
        'ctv|US|sports|*': { outcome: 'failed', attempts: 1, lastStatus: 400, error: 'bad request', delaysMs: [] },
      },
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }
    render(<PlanDiff plan={p} />)
    expect(screen.getByRole('columnheader', { name: 'Result' })).toBeInTheDocument()
    expect(screen.getByText('applied after 3 tries')).toBeInTheDocument()
    expect(screen.getByText('failed: bad request')).toBeInTheDocument()
  })
})
