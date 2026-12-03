import { Badge } from './ui/Badge'
import { PAYMENT_STATUS_LABEL } from '../lib/payments'
import type { PaymentStatus } from '../types/db'

export function StatusBadge({ status }: { status: PaymentStatus }) {
  const tone = status === 'paid' ? 'success' : status === 'partially_paid' ? 'warning' : 'neutral'
  return (
    <Badge tone={tone} dot>
      {PAYMENT_STATUS_LABEL[status]}
    </Badge>
  )
}
