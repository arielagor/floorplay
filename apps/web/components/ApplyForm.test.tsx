import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { FormState } from '@/lib/types'
import { ActionButton } from './ActionButton'
import { ApplyForm } from './ApplyForm'
import { AutoRefresh } from './AutoRefresh'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

const failing = (message: string) =>
  vi.fn(async (_prev: FormState, _fd: FormData): Promise<FormState> => ({
    ok: false,
    message,
    fieldErrors: {},
    values: {},
  }))

describe('ApplyForm', () => {
  it('sends the server-minted idempotency key, and the same key on a resubmit', async () => {
    const action = failing('The ad server changed after this plan was computed.')
    const user = userEvent.setup()
    render(<ApplyForm action={action} planId="p1" idempotencyKey="web-key-0001" opCount={2} riskyCount={0} />)

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Apply 2 changes' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('ad server changed')
    await user.click(screen.getByRole('button', { name: 'Apply 2 changes' }))

    await waitFor(() => expect(action).toHaveBeenCalledTimes(2))
    const keys = action.mock.calls.map((c) => c[1].get('idempotencyKey'))
    expect(keys).toEqual(['web-key-0001', 'web-key-0001'])
  })

  it('requires explicit approval when changes exceed guardrails', async () => {
    const action = failing('x')
    const user = userEvent.setup()
    render(<ApplyForm action={action} planId="p1" idempotencyKey="web-key-0002" opCount={3} riskyCount={1} />)

    const box = screen.getByRole('checkbox', { name: /reviewed the 1 change marked/ })
    expect(box).toBeRequired()
    expect(box).toHaveAccessibleDescription(/plans:approve/)

    await user.click(box)
    await user.click(screen.getByRole('button', { name: 'Apply 3 changes' }))
    await waitFor(() => expect(action).toHaveBeenCalled())
    expect(action.mock.calls[0]![1].get('approveRisky')).toBe('on')
  })
})

describe('ActionButton', () => {
  it('posts hidden fields and shows the error inline', async () => {
    const action = failing('Not allowed with this console token.')
    const user = userEvent.setup()
    render(<ActionButton action={action} label="Delete rule" pendingLabel="Deleting..." hidden={{ id: 'r1' }} variant="danger" />)
    await user.click(screen.getByRole('button', { name: 'Delete rule' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Not allowed')
    expect(action.mock.calls[0]![1].get('id')).toBe('r1')
  })
})

describe('AutoRefresh', () => {
  it('refreshes the page while a job runs and stops when it is done', () => {
    vi.useFakeTimers()
    try {
      const { rerender } = render(<AutoRefresh active everyMs={1000} />)
      expect(screen.getByRole('status')).toHaveTextContent(/updates on its own/)
      act(() => {
        vi.advanceTimersByTime(3000)
      })
      expect(refresh).toHaveBeenCalledTimes(3)
      rerender(<AutoRefresh active={false} everyMs={1000} />)
      act(() => {
        vi.advanceTimersByTime(3000)
      })
      expect(refresh).toHaveBeenCalledTimes(3)
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})
