import { describe, expect, it } from 'vitest'
import { paymentStatus, summarizePayments } from './payments'

describe('payments', () => {
  it('full payment -> paid, nothing remaining', () => {
    expect(summarizePayments('5280.00', [{ amount: 5280 }])).toMatchObject({ status: 'paid', remainingCents: 0, paidCents: 528000 })
  })
  it('partial payment -> partially paid with remaining balance', () => {
    expect(summarizePayments(5280, [{ amount: '2000.50' }])).toMatchObject({ status: 'partially_paid', remainingCents: 327950 })
  })
  it('multiple advances add up exactly', () => {
    const s = summarizePayments(5280, [{ amount: 1000.1 }, { amount: 1000.2 }, { amount: '0.3' }])
    expect(s.paidCents).toBe(200060)
    expect(s.remainingCents).toBe(327940)
    expect(s.status).toBe('partially_paid')
  })
  it('advances followed by the rest -> paid', () => {
    const s = summarizePayments(5280, [{ amount: 1000 }, { amount: 1500 }, { amount: 2780 }])
    expect(s).toMatchObject({ status: 'paid', remainingCents: 0, overpaidCents: 0 })
  })
  it('overpayment is reported, remaining never negative', () => {
    expect(summarizePayments(100, [{ amount: 150 }])).toMatchObject({ status: 'paid', remainingCents: 0, overpaidCents: 5000 })
  })
  it('no payments -> pending', () => {
    expect(summarizePayments(100, [])).toMatchObject({ status: 'pending', remainingCents: 10000 })
    expect(paymentStatus(0, 0)).toBe('pending')
  })
})
