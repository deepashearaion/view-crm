import { CircleCheck, MailCheck } from 'lucide-react';
import type { ComponentProps } from 'react';

import { Badge } from '@/components/ui/badge';
import { formatDateTime } from '@/lib/format';

import { INVOICE_STATUSES, PAYMENT_STATES } from '../constants';
import type { InvoiceStatus, PaymentState } from '../types';

const styles: Record<
  InvoiceStatus,
  { variant: ComponentProps<typeof Badge>['variant']; className?: string }
> = {
  draft: { variant: 'outline', className: 'border-dashed text-muted-foreground' },
  issued: { variant: 'outline', className: 'border-success/30 text-success' },
  cancelled: { variant: 'outline', className: 'text-muted-foreground line-through' },
};

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const label = INVOICE_STATUSES.find((item) => item.value === status)?.label ?? status;
  return (
    <Badge variant={styles[status].variant} className={styles[status].className}>
      {label}
    </Badge>
  );
}

/** "Sent" marker for invoices emailed to the customer. */
export function InvoiceSentBadge({ sentAt }: { sentAt: string }) {
  return (
    <Badge variant="secondary" title={`Emailed ${formatDateTime(sentAt)}`}>
      <MailCheck aria-hidden data-icon="inline-start" />
      Sent
    </Badge>
  );
}

const paymentStyles: Record<PaymentState, string> = {
  unpaid: 'border-lead-warm/30 text-lead-warm-muted-foreground',
  partly_paid: 'border-decision/25 bg-decision-muted text-decision-muted-foreground',
  paid: 'border-success/30 bg-success/10 text-success',
};

/** Paid / Part paid / Unpaid, for issued invoices. */
export function PaymentStatusBadge({ state }: { state: PaymentState }) {
  return (
    <Badge variant="outline" className={paymentStyles[state]}>
      {state === 'paid' && <CircleCheck aria-hidden data-icon="inline-start" />}
      {PAYMENT_STATES[state]}
    </Badge>
  );
}
