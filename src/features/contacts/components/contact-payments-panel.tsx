import { HandCoins, Receipt } from 'lucide-react';
import { Link } from 'react-router-dom';

import { InlineAlert } from '@/components/feedback/inline-alert';
import { Skeleton } from '@/components/ui/skeleton';
import { invoicePaths, paymentMethodLabel } from '@/features/onboarding';
import { formatDate, formatPaise } from '@/lib/format';
import { errorMessage } from '@/services';

import { useContactMoney } from '../hooks/use-contact-money';

interface MoneyIn {
  key: string;
  kind: 'advance' | 'payment';
  amountPaise: number;
  method: string;
  paidOn: string;
  reference: string;
  note: string;
  /** What it was paid against. */
  against: string;
  invoiceId: string | null;
}

function Figure({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: number;
  strong?: boolean;
}) {
  return (
    <div className="rounded-lg border px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={strong ? 'text-lg font-semibold tabular-nums' : 'font-medium tabular-nums'}>
        {formatPaise(value)}
      </dd>
    </div>
  );
}

/**
 * Everything a contact has paid, newest first: advances on their leads and payments against
 * their invoices, with totals and what is still owed on issued invoices.
 */
export function ContactPaymentsPanel({ contactId }: { contactId: string }) {
  const { canViewInvoices, invoices, payments, advances, isPending, error } =
    useContactMoney(contactId);

  if (error) return <InlineAlert>{errorMessage(error, 'Couldn’t load payments.')}</InlineAlert>;
  if (isPending) return <Skeleton className="h-28 w-full" />;

  const invoiceNumber = (id: string) =>
    invoices.find((invoice) => invoice.id === id)?.number ?? 'an invoice';
  const entries: MoneyIn[] = [
    ...advances.map((advance) => ({
      key: `advance-${advance.id}`,
      kind: 'advance' as const,
      amountPaise: advance.amountPaise,
      method: paymentMethodLabel(advance.method),
      paidOn: advance.paidOn,
      reference: advance.reference,
      note: advance.note,
      against: `Advance · Lead #${String(advance.enquirySeq)}`,
      invoiceId: null,
    })),
    ...payments.map((payment) => ({
      key: `payment-${payment.id}`,
      kind: 'payment' as const,
      amountPaise: payment.amountPaise,
      method: paymentMethodLabel(payment.method),
      paidOn: payment.paidOn,
      reference: payment.reference,
      note: payment.note,
      against: `Payment on ${invoiceNumber(payment.invoiceId)}`,
      invoiceId: payment.invoiceId,
    })),
  ].sort((a, b) => b.paidOn.localeCompare(a.paidOn));

  const issued = invoices.filter((invoice) => invoice.status === 'issued');
  const invoiced = issued.reduce((sum, invoice) => sum + invoice.totalPaise, 0);
  const received = entries.reduce((sum, entry) => sum + entry.amountPaise, 0);
  const outstanding = issued.reduce((sum, invoice) => sum + invoice.balancePaise, 0);

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Figure label="Invoiced" value={invoiced} />
        <Figure label="Received" value={received} />
        <Figure label="Outstanding" value={outstanding} strong />
      </dl>
      {!canViewInvoices && (
        <p className="text-xs text-muted-foreground">
          You don’t have access to invoices, so only advances are shown.
        </p>
      )}

      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">No payments from this contact yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {entries.map((entry) => {
            const Icon = entry.kind === 'advance' ? HandCoins : Receipt;
            return (
              <li key={entry.key} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {entry.invoiceId ? (
                      <Link to={invoicePaths.detail(entry.invoiceId)} className="hover:underline">
                        {entry.against}
                      </Link>
                    ) : (
                      entry.against
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[formatDate(entry.paidOn), entry.method, entry.reference, entry.note]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <span className="shrink-0 font-medium tabular-nums">
                  {formatPaise(entry.amountPaise)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
