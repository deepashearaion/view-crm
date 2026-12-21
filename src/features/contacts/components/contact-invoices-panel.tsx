import { CircleCheck, Download, FilePlus2, Send } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { InlineAlert } from '@/components/feedback/inline-alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAccess } from '@/features/auth';
import {
  InvoiceStatusBadge,
  PaymentStatusBadge,
  RecordPaymentDialog,
  invoicePaths,
  useInvoiceActions,
  type Invoice,
} from '@/features/onboarding';
import { formatDate, formatPaise } from '@/lib/format';
import { errorMessage } from '@/services';

import { useContactMoney } from '../hooks/use-contact-money';

/**
 * A contact's invoices, newest first, with each one's balance and buttons to download its PDF,
 * email it to the customer and mark it as paid.
 */
export function ContactInvoicesPanel({ contactId }: { contactId: string }) {
  const access = useAccess();
  const canCreate = access.can('invoices', 'create');
  const canEdit = access.can('invoices', 'edit');
  const { canViewInvoices, invoices, isPending, error } = useContactMoney(contactId);
  const { actions, dialogs } = useInvoiceActions();
  const [paying, setPaying] = useState<{ invoice: Invoice; balancePaise: number } | null>(null);

  if (!canViewInvoices)
    return <p className="text-sm text-muted-foreground">You don’t have access to invoices.</p>;

  return (
    <div className="space-y-3">
      {canCreate && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" asChild>
            <Link to={invoicePaths.createForContact(contactId)}>
              <FilePlus2 aria-hidden />
              New invoice
            </Link>
          </Button>
        </div>
      )}
      {error ? (
        <InlineAlert>{errorMessage(error, 'Couldn’t load invoices.')}</InlineAlert>
      ) : isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : invoices.length === 0 ? (
        <p className="text-sm text-muted-foreground">No invoices for this contact yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {invoices.map((invoice) => {
            const issued = invoice.status === 'issued';
            const owing = issued && invoice.balancePaise > 0;
            const name = invoice.number ?? 'draft invoice';
            return (
              <li key={invoice.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <Link
                  to={invoicePaths.detail(invoice.id)}
                  className="min-w-0 flex-1 rounded-sm hover:underline"
                >
                  <span className="block truncate font-medium">
                    {invoice.number ?? 'Draft invoice'}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {invoice.issueDate
                      ? [
                          `Issued ${formatDate(invoice.issueDate)}`,
                          invoice.dueDate && `due ${formatDate(invoice.dueDate)}`,
                          invoice.sentAt && `emailed ${formatDate(invoice.sentAt)}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : `Created ${formatDate(invoice.createdAt)}`}
                  </span>
                </Link>
                <div className="flex shrink-0 flex-wrap justify-end gap-1">
                  <InvoiceStatusBadge status={invoice.status} />
                  {issued && <PaymentStatusBadge state={invoice.paymentState} />}
                </div>
                <div className="w-28 shrink-0 text-right tabular-nums">
                  <span className="block font-medium">{formatPaise(invoice.totalPaise)}</span>
                  {owing && (
                    <span className="block text-xs text-muted-foreground">
                      {formatPaise(invoice.balancePaise)} due
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 gap-0.5">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Download ${name} as PDF`}
                    title="Download PDF"
                    onClick={() => {
                      actions.download(invoice);
                    }}
                  >
                    <Download aria-hidden />
                  </Button>
                  {canEdit && (
                    <>
                      {/* Only issued invoices can be emailed: a draft has no number yet. */}
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Email ${name} to the customer`}
                        title={
                          !issued
                            ? 'Issue the invoice before sending it'
                            : !invoice.billToEmail
                              ? 'Add a bill-to email on the invoice to send it'
                              : invoice.sentAt
                                ? 'Send again'
                                : 'Send to customer'
                        }
                        disabled={!issued || !invoice.billToEmail}
                        onClick={() => {
                          actions.send(invoice);
                        }}
                      >
                        <Send aria-hidden />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Mark ${name} as paid`}
                        title={
                          owing
                            ? 'Mark as paid'
                            : issued
                              ? 'Already paid in full'
                              : 'Issue the invoice before recording payment'
                        }
                        disabled={!owing}
                        onClick={() => {
                          setPaying({ invoice, balancePaise: invoice.balancePaise });
                        }}
                      >
                        <CircleCheck aria-hidden />
                      </Button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Mark as paid: the dialog starts at the full balance, so confirming settles it. */}
      <RecordPaymentDialog
        invoice={paying?.invoice ?? null}
        balancePaise={paying?.balancePaise ?? 0}
        onOpenChange={(open) => {
          if (!open) setPaying(null);
        }}
      />
      {dialogs}
    </div>
  );
}
