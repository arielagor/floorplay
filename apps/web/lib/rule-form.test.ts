// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { rule } from '@/test/fixtures'
import { apiErrorsToFields, checkRuleForm, readRuleForm, ruleToFormValues, type RuleFormValues } from './rule-form'

const valid: RuleFormValues = {
  device: 'ctv',
  geo: 'us',
  genre: 'Sports',
  demandPartner: '',
  floorCpm: '4.50',
  status: 'active',
  note: 'NFL',
}

describe('checkRuleForm (the same rules the API enforces)', () => {
  it('accepts a valid form and converts the CPM to micros', () => {
    const r = checkRuleForm(valid, 'northpoint')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.input.floorMicros).toBe(4_500_000)
  })

  it('reports every bad field at once', () => {
    const r = checkRuleForm({ ...valid, device: 'fridge', geo: 'USA', floorCpm: '4.555' }, 'northpoint')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(Object.keys(r.errors).sort()).toEqual(['device', 'floorMicros', 'geo'])
      expect(r.errors.floorMicros).toMatch(/two decimals/)
    }
  })

  it('rejects an active rule with no concrete dimension', () => {
    const r = checkRuleForm({ ...valid, device: '*', geo: '', genre: '' }, 'northpoint')
    expect(r.ok).toBe(false)
  })

  it('rejects a floor outside the allowed range', () => {
    const r = checkRuleForm({ ...valid, floorCpm: '0.00' }, 'northpoint')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.floorMicros).toMatch(/between/)
  })
})

describe('form value plumbing', () => {
  it('reads FormData, defaulting status to active', () => {
    const fd = new FormData()
    fd.set('device', 'ctv')
    fd.set('floorCpm', '3')
    expect(readRuleForm(fd)).toMatchObject({ device: 'ctv', floorCpm: '3', status: 'active', geo: '' })
  })

  it('turns a rule back into form values, wildcards as blanks', () => {
    const values = ruleToFormValues(rule('ctv|*|sports|*', 6_250_000, { note: 'x', status: 'paused' }))
    expect(values).toEqual({
      device: 'ctv',
      geo: '',
      genre: 'sports',
      demandPartner: '',
      floorCpm: '6.25',
      status: 'paused',
      note: 'x',
    })
    expect(checkRuleForm(values, 'northpoint').ok).toBe(true)
  })

  it('maps API field errors onto fields and keeps the rest as a message', () => {
    expect(
      apiErrorsToFields([
        { message: 'Geo bad', field: 'geo' },
        { message: 'Geo also bad', field: 'geo' },
        { message: 'Version stale', field: 'expectedVersion' },
        { message: 'Other' },
      ])
    ).toEqual({ fieldErrors: { geo: 'Geo bad' }, message: 'Version stale Other' })
    expect(apiErrorsToFields([{ message: 'x', field: 'note' }]).message).toBeNull()
  })
})
