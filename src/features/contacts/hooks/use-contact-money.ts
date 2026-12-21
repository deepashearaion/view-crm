import { useAccess } from '@/features/auth';
import {
  useAllInvoices,
  usePayments,
  withBalances,
  type InvoicePayment,
  type InvoiceWithBalance,
} from '@/features/onboarding';
import { advancesByInvoice, useAdvances, useQuotes, type Advance } from '@/features/quotes';

export interface ContactMoney {
  /** Whether this user may see invoices (and so payments against them). */
  canViewInvoices: boolean;
  /** The contact's invoices, newest first, each with what was paid and what is still owed. */
  invoices: InvoiceWithBalance[];
  /** Payments received against the contact's invoices. */
  payments: InvoicePayment[];
  /** Advances taken on any of the contact's leads. */
  advances: Advance[];
  isPending: boolean;
  error: Error | null;
}

/** A contact's invoices, payments and advances, with each invoice's balance worked out. */
export function useContactMoney(contactId: string): ContactMoney {
  const access = useAccess();
  const canViewInvoices = access.can('invoices', 'view');
  const invoicesQuery = useAllInvoices({ contactId }, { enabled: canViewInvoices });
  const paymentsQuery = usePayments({ enabled: canViewInvoices });
  const quotesQuery = useQuotes();
  const advancesQuery = useAdvances();

  const quotes = (quotesQuery.data ?? []).filter((quote) => quote.contactId === contactId);
  const advances = (advancesQuery.data ?? []).filter((advance) => advance.contactId === contactId);
  const rawInvoices = invoicesQuery.data ?? [];
  const invoiceIds = new Set(rawInvoices.map((invoice) => invoice.id));
  const payments = (paymentsQuery.data ?? []).filter((payment) =>
    invoiceIds.has(payment.invoiceId),
  );
  const invoices = withBalances(rawInvoices, payments, advancesByInvoice(quotes, advances)).sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt),
  );
  const queries = canViewInvoices
    ? [invoicesQuery, paymentsQuery, quotesQuery, advancesQuery]
    : [quotesQuery, advancesQuery];
  return {
    canViewInvoices,
    invoices,
    payments,
    advances,
    isPending: queries.some((query) => query.isPending),
    error: queries.find((query) => query.error)?.error ?? null,
  };
}
