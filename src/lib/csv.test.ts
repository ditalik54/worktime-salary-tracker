import { describe, expect, it } from 'vitest'
import { escapeCsv, toCsv } from './csv'
import { entriesCsv, salaryHistoryCsv } from './exports'
import type { PayPeriod, WorkEntry, WorkObject } from '../types/db'

describe('csv', () => {
  it('escapes delimiters, quotes and newlines', () => {
    expect(escapeCsv('a;b')).toBe('"a;b"')
    expect(escapeCsv('say "hi"')).toBe('"say ""hi"""')
    expect(escapeCsv('x\ny')).toBe('"x\ny"')
  })
  it('neutralises spreadsheet formulas', () => {
    expect(escapeCsv('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(escapeCsv('-12,5')).toBe('-12,5')
  })
  it('adds a BOM and CRLF', () => {
    expect(toCsv(['a'], [[1]])).toBe('﻿a\r\n1\r\n')
  })
  it('exports entries with object names and comma decimals', () => {
    const objects = [{ id: 'A', name: 'Об’єкт А' }] as WorkObject[]
    const entries = [{ work_date: '2027-01-12', work_object_id: 'A', hours: 7.5, comment: 'ok' }] as WorkEntry[]
    expect(entriesCsv(entries, objects)).toBe('﻿Дата;Об\'єкт;Години;Коментар\r\n2027-01-12;Об’єкт А;7,50;ok\r\n')
  })
  it('exports salary history with remaining balance', () => {
    const p = {
      period_start: '2027-01-10', period_end: '2027-02-09', payment_date: '2027-02-25', total_hours: 200,
      hourly_rate_snapshot: 30, tax_percentage_snapshot: 12, gross_salary: 6000, tax_amount: 720, net_salary: 5280,
      paid_amount: 1000, status: 'partially_paid', is_finalized: true, currency: 'PLN',
    } as PayPeriod
    const line = salaryHistoryCsv([p]).split('\r\n')[1]
    expect(line).toBe('2027-01-10;2027-02-09;2027-02-25;200,00;30,00;12,00;6000,00;720,00;5280,00;1000,00;0,00;5280,00;0,00;4280,00;Частково виплачено;Так;PLN')
  })
})
