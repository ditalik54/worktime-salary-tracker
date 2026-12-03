import { describe, expect, it } from 'vitest'
import { parseHours, validateEntry } from './validation'

const base = { work_date: '2027-01-12', work_object_id: 'A', hours: '8', comment: '' }

describe('validateEntry', () => {
  it('accepts a valid entry', () => {
    expect(validateEntry(base)).toEqual({ errors: {}, hours: 8 })
  })
  it('supports decimal hours with dot or comma', () => {
    expect(validateEntry({ ...base, hours: '7.5' }).hours).toBe(7.5)
    expect(validateEntry({ ...base, hours: '8,25' }).hours).toBe(8.25)
  })
  it('rejects zero, negative and non-numeric hours', () => {
    expect(validateEntry({ ...base, hours: '0' }).errors.hours).toBeTruthy()
    expect(validateEntry({ ...base, hours: '-2' }).errors.hours).toBeTruthy()
    expect(validateEntry({ ...base, hours: 'abc' }).errors.hours).toBeTruthy()
    expect(validateEntry({ ...base, hours: '8.255' }).errors.hours).toBeTruthy()
    expect(validateEntry({ ...base, hours: '25' }).errors.hours).toBeTruthy()
  })
  it('requires date and object', () => {
    const r = validateEntry({ ...base, work_date: '', work_object_id: '' })
    expect(r.errors.work_date).toBeTruthy()
    expect(r.errors.work_object_id).toBeTruthy()
    expect(r.hours).toBeNull()
  })
  it('parseHours', () => {
    expect(parseHours('12')).toBe(12)
    expect(parseHours('')).toBeNull()
  })
})
