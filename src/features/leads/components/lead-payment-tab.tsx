import { Banknote, ExternalLink, HandCoins, Receipt, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { InlineAlert } from '@/components/feedback/inline-alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAccess } from '@/features/auth';
import {
  InvoiceStatusBadge,
  PaymentStatusBadge,
  RecordPaymentDialog,
  invoiceBalance,
  invoicePaths,
  paymentMethodLabel,
  paymentsByInvoice,
  useAllInvoices,
  usePayments,
  type Invoice,
} from '@/features/onboarding';
import {
  ADVANCE_AGAINST_LABELS,
  advancesByInvoice,
  useDeleteAdvance,
  type Advance,
  type Quote,
} from '@/features/quotes';
import { formatDate, formatPaise, rupeesToPaise } from '@/lib/format';
import { errorMessage } from '@/services';

import { AdvanceDialog } from './advance-dialog';
import type { LeadRow } from './lead-columns';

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
 * Money for one lead: each advance (against the quote or the lead), then each invoice with
 * balance = quote total − advance − later payments, and the payments received on it.
 */
export function LeadPaymentTab({
  lead,
  quotes,
  advances,
  canEdit,
}: {
  lead: LeadRow;
  /** This lead's quotes, newest first. */
  quotes: readonly Quote[];
  /** This lead's advances. */
  advances: readonly Advance[];
  canEdit: boolean;
}) {
  const access = useAccess();
  const canViewInvoices = access.can('invoices', 'view');
  const canRecordPayment = access.can('invoices', 'edit');
  const invoiceIds = useMemo(
    () => new Set(quotes.flatMap((quote) => (quote.invoiceId ? [quote.invoiceId] : []))),
    [quotes],
  );
  const invoicesQuery = useAllInvoices(
    { contactId: lead.contactId },
    { enabled: canViewInvoices && invoiceIds.size > 0 },
  );
  const paymentsQuery = usePayments({ enabled: canViewInvoices && invoiceIds.size > 0 });
  const removeAdvance = useDeleteAdvance();
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const [undoing, setUndoing] = useState<Advance | null>(null);
  const [paying, setPaying] = useState<{ invoice: Invoice; balancePaise: number } | null>(null);

  const invoices = (invoicesQuery.data ?? []).filter((invoice) => invoiceIds.has(invoice.id));
  const advanceByInvoice = advancesByInvoice(quotes, advances);
  const paidByInvoice = paymentsByInvoice(paymentsQuery.data ?? []);
  const payments = (paymentsQuery.data ?? []).filter((payment) =>
    invoiceIds.has(payment.invoiceId),
  );

  const advanceTotal = advances.reduce((sum, advance) => sum + advance.amountPaise, 0);
  const paidTotal = payments.reduce((sum, payment) => sum + payment.amountPaise, 0);
  // The quote the customer took, else the newest one.
  const mainQuote = quotes.find((quote) => quote.status === 'accepted') ?? quotes[0];
  const quoteTotal = mainQuote ? rupeesToPaise(mainQuote.total) : 0;
  const invoiceTotal = invoices
    .filter((invoice) => invoice.status === 'issued')
    .reduce((sum, invoice) => sum + invoice.totalPaise, 0);
  const owedOn = invoiceTotal > 0 ? invoiceTotal : quoteTotal;
  const balance = Math.max(0, owedOn - advanceTotal - paidTotal);
  const quoteNumber = (id: string | null) => quotes.find((quote) => quote.id === id)?.number;

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Figure label={invoiceTotal > 0 ? 'Invoiced' : 'Quote total'} value={owedOn} />
        <Figure label="Advance" value={advanceTotal} />
        <Figure label="Paid after invoice" value={paidTotal} />
        <Figure label="Balance" value={balance} strong />
      </dl>
      <p className="-mt-3 text-xs text-muted-foreground">
        Balance = {invoiceTotal > 0 ? 'invoice' : 'quote'} total − advance − payments.
        {!mainQuote && ' There is no quote yet.'}
      </p>

      <section className="space-y-2" aria-label="Advances">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-medium">Advances</h3>
          {canEdit && (
            <Button
              size="sm"
              variant="outline"
              className="ml-auto"
              onClick={() => {
                setAdvanceOpen(true);
              }}
            >
              <HandCoins aria-hidden />
              Take advance
            </Button>
          )}
        </div>
        {advances.length === 0 ? (
          <p className="text-sm text-muted-foreground">No advance taken.</p>
        ) : (
          <ul className="divide-y rounded-lg border text-sm">
            {advances.map((advance) => (
              <li key={advance.id} className="flex items-start gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium tabular-nums">
                    {formatPaise(advance.amountPaise)}{' '}
                    <span className="font-normal text-muted-foreground">
                      · {paymentMethodLabel(advance.method)} ·{' '}
                      {advance.against === 'quote'
                        ? `Against ${quoteNumber(advance.quoteId) ?? 'a quote'}`
                        : ADVANCE_AGAINST_LABELS.lead}
                    </span>
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[formatDate(advance.paidOn), advance.reference, advance.note]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {canEdit && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Undo advance of ${formatPaise(advance.amountPaise)}`}
                    title="Undo (recorded by mistake)"
                    onClick={() => {
                      setUndoing(advance);
                    }}
                  >
                    <Undo2 aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2" aria-label="Invoices and payments">
        <h3 className="text-sm font-medium">Invoice and payments</h3>
        {invoiceIds.size === 0 ? (
          <p className="text-sm text-muted-foreground">
            No invoice yet. Once the customer accepts a quote, raise the invoice from it: the
            advance comes off its balance.
          </p>
        ) : !canViewInvoices ? (
          <p className="text-sm text-muted-foreground">
            You don’t have access to invoices, so payments aren’t shown.
          </p>
        ) : invoicesQuery.isError ? (
          <InlineAlert>
            {errorMessage(invoicesQuery.error, 'Couldn’t load the invoices.')}
          </InlineAlert>
        ) : invoicesQuery.isPending || paymentsQuery.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : (
          <ul className="space-y-3">
            {invoices.map((invoice) => {
              const advancePaise = advanceByInvoice.get(invoice.id) ?? 0;
              const owed = invoiceBalance(invoice, paidByInvoice.get(invoice.id), advancePaise);
              const own = payments.filter((payment) => payment.invoiceId === invoice.id);
              return (
                <li key={invoice.id} className="space-y-2 rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Receipt aria-hidden className="size-4 text-muted-foreground" />
                    <span className="font-medium">{invoice.number ?? 'Draft invoice'}</span>
                    <InvoiceStatusBadge status={invoice.status} />
                    {invoice.status === 'issued' && (
                      <PaymentStatusBadge state={owed.paymentState} />
                    )}
                    <Button size="sm" variant="ghost" className="ml-auto" asChild>
                      <Link to={invoicePaths.detail(invoice.id)}>
                        <ExternalLink aria-hidden />
                        Open
                      </Link>
                    </Button>
                  </div>
                  <p className="text-muted-foreground tabular-nums">
                    {formatPaise(invoice.totalPaise)} − {formatPaise(advancePaise)} advance −{' '}
                    {formatPaise(owed.paidPaise)} paid ={' '}
                    <span className="font-medium text-foreground">
                      {formatPaise(
                        invoice.status === 'issued'
                          ? owed.balancePaise
                          : Math.max(0, invoice.totalPaise - advancePaise - owed.paidPaise),
                      )}{' '}
                      {invoice.status === 'draft' ? 'due once issued' : 'balance'}
                    </span>
                  </p>
                  {own.length > 0 && (
                    <ul className="divide-y rounded-md border">
                      {own.map((payment) => (
                        <li key={payment.id} className="px-3 py-1.5">
                          <span className="font-medium tabular-nums">
                            {formatPaise(payment.amountPaise)}
                          </span>{' '}
                          <span className="text-muted-foreground">
                            ·{' '}
                            {[
                              paymentMethodLabel(payment.method),
                              formatDate(payment.paidOn),
                              payment.reference,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {canRecordPayment && invoice.status === 'issued' && owed.balancePaise > 0 && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setPaying({ invoice, balancePaise: owed.balancePaise });
                      }}
                    >
                      <Banknote aria-hidden />
                      Record payment
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <AdvanceDialog
        open={advanceOpen}
        onOpenChange={setAdvanceOpen}
        lead={lead}
        quotes={quotes}
        advances={advances}
      />

      <RecordPaymentDialog
        invoice={paying?.invoice ?? null}
        balancePaise={paying?.balancePaise ?? 0}
        onOpenChange={(open) => {
          if (!open) setPaying(null);
        }}
      />

      <ConfirmDialog
        open={undoing !== null}
        onOpenChange={(open) => {
          if (!open) setUndoing(null);
        }}
        title="Undo this advance?"
        description={
          undoing
            ? `${formatPaise(undoing.amountPaise)} received on ${formatDate(undoing.paidOn)} will be removed, and any invoice balance goes up by that much.`
            : ''
        }
        confirmLabel="Undo advance"
        destructive
        pending={removeAdvance.isPending}
        onConfirm={() => {
          if (!undoing) return;
          removeAdvance.mutate(undoing.id, {
            onSuccess: () => {
              toast.success('Advance removed.');
              setUndoing(null);
            },
            onError: (error) => {
              toast.error(errorMessage(error, 'Couldn’t undo the advance.'));
            },
          });
        }}
      />
    </div>
  );
}
