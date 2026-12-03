import { toScaled } from './money'
import type { Numeric, PaymentStatus } from '../types/db'

/** Same rule as the database trigger compute_pay_period(). */
export function paymentStatus(netCents: number, paidCents: number): PaymentStatus {
  if (paidCents <= 0) return 'pending'
  if (paidCents >= netCents) return 'paid'
  return 'partially_paid'
}

export interface PaymentSummary {
  expectedCents: number
  paidCents: number
  /** never negative; overpayment is reported separately */
  remainingCents: number
  overpaidCents: number
  status: PaymentStatus
}

export function summarizePayments(net: Numeric, payments: Array<{ amount: Numeric }>): PaymentSummary {
  const expectedCents = toScaled(net)
  const paidCents = payments.reduce((acc, p) => acc + toScaled(p.amount), 0)
  const diff = expectedCents - paidCents
  return {
    expectedCents,
    paidCents,
    remainingCents: Math.max(0, diff),
    overpaidCents: Math.max(0, -diff),
    status: paymentStatus(expectedCents, paidCents),
  }
}

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pending: 'Очікується',
  partially_paid: 'Частково виплачено',
  paid: 'Виплачено',
}

export const PAYMENT_TYPE_LABEL = {
  advance: 'Аванс',
  partial: 'Часткова виплата',
  salary: 'Зарплата',
} as const
