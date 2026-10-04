import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { RuleFormValues } from '@/lib/rule-form'
import type { FormState } from '@/lib/types'
import { RuleForm } from './RuleForm'

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}))

const blank: RuleFormValues = {
  device: 'ctv',
  geo: '',
  genre: '',
  demandPartner: '',
  floorCpm: '',
  status: 'active',
  note: '',
}

function setup(action = vi.fn<(prev: FormState, fd: FormData) => Promise<FormState>>(), initial = blank) {
  const user = userEvent.setup()
  render(<RuleForm action={action} publisherId="northpoint" initial={initial} />)
  return { user, action }
}

describe('RuleForm', () => {
  it('labels every control so it is reachable by name', () => {
    setup()
    for (const name of ['Device', 'Geo', 'Genre', 'Demand partner', 'Floor (CPM, USD)', 'Active', /Paused/, /Why/]) {
      expect(screen.getByLabelText(name)).toBeInTheDocument()
    }
  })

  it('blocks an invalid submit, marks fields invalid, links the messages and focuses the first', async () => {
    const { user, action } = setup()
    await user.type(screen.getByLabelText('Geo'), 'U1')
    await user.type(screen.getByLabelText('Floor (CPM, USD)'), '4.555')
    await user.click(screen.getByRole('button', { name: 'Create rule' }))

    expect(action).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Fix the highlighted fields.')

    const geo = screen.getByLabelText('Geo')
    expect(geo).toHaveAttribute('aria-invalid', 'true')
    expect(geo).toHaveAccessibleDescription(/Two-letter country code.*two-letter country code/i)
    expect(geo).toHaveFocus()

    const cpm = screen.getByLabelText('Floor (CPM, USD)')
    expect(cpm).toHaveAttribute('aria-invalid', 'true')
    expect(cpm).toHaveAccessibleDescription(/up to two decimals/)
  })

  it('submits a valid form to the server action with the typed values', async () => {
    const action = vi.fn(async (_prev: FormState, _fd: FormData): Promise<FormState> => ({
      ok: true,
      message: null,
      fieldErrors: {},
      values: {},
    }))
    const { user } = setup(action)
    await user.type(screen.getByLabelText('Geo'), 'US')
    await user.type(screen.getByLabelText('Genre'), 'sports')
    await user.type(screen.getByLabelText('Floor (CPM, USD)'), '6.25')
    await user.click(screen.getByLabelText(/Paused/))
    await user.click(screen.getByRole('button', { name: 'Create rule' }))

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1))
    const fd = action.mock.calls[0]![1]
    expect(Object.fromEntries(fd.entries())).toMatchObject({
      device: 'ctv',
      geo: 'US',
      genre: 'sports',
      floorCpm: '6.25',
      status: 'paused',
    })
    expect(fd.has('id')).toBe(false)
  })

  it('shows errors the server returns (the API is the authority) on the right field', async () => {
    const action = vi.fn(async (): Promise<FormState> => ({
      ok: false,
      message: 'An active rule already covers exactly this segment.',
      fieldErrors: { genre: 'Genre is reserved.' },
      values: {},
    }))
    const { user } = setup(action, { ...blank, geo: 'US', floorCpm: '5' })
    await user.click(screen.getByRole('button', { name: 'Create rule' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('already covers exactly this segment')
    const genre = screen.getByLabelText('Genre')
    expect(genre).toHaveAttribute('aria-invalid', 'true')
    expect(genre).toHaveAccessibleDescription(/Genre is reserved/)
    await waitFor(() => expect(genre).toHaveFocus())
    // The operator's input survives the failed round trip.
    expect(screen.getByLabelText('Geo')).toHaveValue('US')
  })

  it('carries the id and loaded version when editing, for optimistic concurrency', async () => {
    const action = vi.fn(async (): Promise<FormState> => ({ ok: true, message: null, fieldErrors: {}, values: {} }))
    const user = userEvent.setup()
    render(
      <RuleForm
        action={action}
        publisherId="northpoint"
        initial={{ ...blank, geo: 'US', floorCpm: '5.00' }}
        rule={{ id: 'rule-1', version: 4 }}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(action).toHaveBeenCalled())
    const fd = (action.mock.calls[0] as unknown as [FormState, FormData])[1]
    expect(fd.get('id')).toBe('rule-1')
    expect(fd.get('expectedVersion')).toBe('4')
  })

  it('counts note characters against the limit', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText(/Why/), 'NFL')
    expect(screen.getByText('3/280')).toBeInTheDocument()
  })
})
