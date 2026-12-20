import { Banknote, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDate, formatPaise } from '@/lib/format';
import { errorMessage } from '@/services';

import { paymentMethodLabel } from '../constants';
import { useDeletePayment } from '../hooks/use-payments';
import type { Invoice, InvoiceBalance, InvoicePayment } from '../types';
import { PaymentStatusBadge } from './invoice-status-badge';

interface InvoicePaymentsCardProps {
  invoice: Invoice;
  balance: InvoiceBalance;
  /** This invoice's payments, newest first. */
  payments: InvoicePayment[];
  loading: boolean;
  /** invoices.edit: record and undo payments. */
  canRecord: boolean;
  onRecord: () => void;
}

/**
 * Advance, paid so far, balance due (total − advance − payments), and each payment received
 * (with undo for mistakes).
 */
export function InvoicePaymentsCard({
  invoice,
  balance,
  payments,
  loading,
  canRecord,
  onRecord,
}: InvoicePaymentsCardProps) {
  const remove = useDeletePayment();
  const [undoing, setUndoing] = useState<InvoicePayment | null>(null);
  const isIssued = invoice.status === 'issued';

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          Payments
          {isIssued && <PaymentStatusBadge state={balance.paymentState} />}
        </CardTitle>
        <CardDescription>
          {invoice.status === 'cancelled'
            ? 'This invoice is cancelled, so nothing is owed on it.'
            : balance.balancePaise > 0
              ? `${formatPaise(balance.balancePaise)} still to collect.`
              : 'Paid in full.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl
          className={
            balance.advancePaise > 0
              ? 'grid grid-cols-3 gap-3 text-sm'
              : 'grid grid-cols-2 gap-3 text-sm'
          }
        >
          {balance.advancePaise > 0 && (
            <div>
              <dt className="text-xs text-muted-foreground">Advance</dt>
              <dd className="font-medium tabular-nums">{formatPaise(balance.advancePaise)}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs text-muted-foreground">Received</dt>
            <dd className="font-medium tabular-nums">{formatPaise(balance.paidPaise)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Balance due</dt>
            <dd className="font-medium tabular-nums">{formatPaise(balance.balancePaise)}</dd>
          </div>
        </dl>

        {loading ? (
          <p className="text-sm text-muted-foreground">Loading payments…</p>
        ) : (
          payments.length > 0 && (
            <ul className="divide-y rounded-lg border text-sm">
              {payments.map((payment) => (
                <li key={payment.id} className="flex items-start gap-2 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium tabular-nums">
                      {formatPaise(payment.amountPaise)}{' '}
                      <span className="font-normal text-muted-foreground">
                        · {paymentMethodLabel(payment.method)}
                      </span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[formatDate(payment.paidOn), payment.reference, payment.note]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  {canRecord && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Undo payment of ${formatPaise(payment.amountPaise)}`}
                      title="Undo (recorded by mistake)"
                      onClick={() => {
                        setUndoing(payment);
                      }}
                    >
                      <Undo2 aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        )}

        {canRecord && isIssued && balance.balancePaise > 0 && (
          <Button className="w-full" onClick={onRecord}>
            <Banknote aria-hidden />
            {balance.paidPaise + balance.advancePaise > 0
              ? 'Record another payment'
              : 'Mark as paid'}
          </Button>
        )}
      </CardContent>

      <ConfirmDialog
        open={undoing !== null}
        onOpenChange={(open) => {
          if (!open) setUndoing(null);
        }}
        title="Undo this payment?"
        description={
          undoing
            ? `${formatPaise(undoing.amountPaise)} by ${paymentMethodLabel(undoing.method)} on ${formatDate(undoing.paidOn)} will be removed, and the amount goes back to To collect.`
            : ''
        }
        confirmLabel="Undo payment"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!undoing) return;
          remove.mutate(undoing.id, {
            onSuccess: () => {
              toast.success('Payment removed.');
              setUndoing(null);
            },
            onError: (error) => {
              toast.error(errorMessage(error, 'Couldn’t undo the payment.'));
            },
          });
        }}
      />
    </Card>
  );
}
