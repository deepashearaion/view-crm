import type {
  Invoice,
  InvoiceBalance,
  InvoicePayment,
  InvoiceWithBalance,
  PaymentState,
} from './types';

/** Sums payments per invoice id, in paise, with the latest payment date. */
export function paymentsByInvoice(
  payments: readonly InvoicePayment[],
): Map<string, { paidPaise: number; lastPaidOn: string | null }> {
  const map = new Map<string, { paidPaise: number; lastPaidOn: string | null }>();
  for (const payment of payments) {
    const entry = map.get(payment.invoiceId) ?? { paidPaise: 0, lastPaidOn: null };
    entry.paidPaise += payment.amountPaise;
    if (!entry.lastPaidOn || payment.paidOn > entry.lastPaidOn) entry.lastPaidOn = payment.paidOn;
    map.set(payment.invoiceId, entry);
  }
  return map;
}

/**
 * What has been paid on an invoice and what is still owed: total − advance − payments. The
 * advance is what was taken before the invoice, against its quote or lead. Only issued invoices
 * can be owed: drafts aren't due yet, and cancelled ones are void.
 */
export function invoiceBalance(
  invoice: Invoice,
  paid: { paidPaise: number; lastPaidOn: string | null } | undefined,
  advancePaise = 0,
): InvoiceBalance {
  const paidPaise = paid?.paidPaise ?? 0;
  const received = paidPaise + advancePaise;
  const owing = invoice.status === 'issued' && !invoice.cancelledAt;
  const balancePaise = owing ? Math.max(0, invoice.totalPaise - received) : 0;
  const paymentState: PaymentState =
    received > 0 && received >= invoice.totalPaise
      ? 'paid'
      : received > 0
        ? 'partly_paid'
        : 'unpaid';
  return {
    paidPaise,
    advancePaise,
    balancePaise,
    paymentState,
    lastPaidOn: paid?.lastPaidOn ?? null,
  };
}

/** Each invoice with its paid amount and balance due. */
export function withBalances(
  invoices: readonly Invoice[],
  payments: readonly InvoicePayment[],
  /** invoice id → advance in paise (see useInvoiceAdvances). */
  advances?: ReadonlyMap<string, number>,
): InvoiceWithBalance[] {
  const paid = paymentsByInvoice(payments);
  return invoices.map((invoice) => ({
    ...invoice,
    ...invoiceBalance(invoice, paid.get(invoice.id), advances?.get(invoice.id)),
  }));
}
