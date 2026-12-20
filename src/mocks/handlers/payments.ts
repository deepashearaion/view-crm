import type { InvoicePaymentDto, PaymentMethod } from '@/features/onboarding';

import { currentUserId, newId, reserveIds } from '../db';
import { loadValue, saveValue } from '../persist';
import { mock, mockError } from '../router';

/**
 * Payments received against invoices, until the Go invoice API records them. Invoices live in
 * the backend, so this can't check amounts against the invoice total: the UI does that.
 */
const STORAGE_KEY = 'invoice-payments';
const METHODS: PaymentMethod[] = ['cash', 'upi', 'bank_transfer', 'cheque', 'card', 'other'];

let payments: InvoicePaymentDto[] = [];

const ready: Promise<void> = (async () => {
  const saved = await loadValue<InvoicePaymentDto[]>(STORAGE_KEY);
  if (!saved) return;
  payments = saved;
  reserveIds(saved.map((payment) => payment.id));
})();

const persist = () => saveValue(STORAGE_KEY, payments);

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

mock('GET', '/api/invoice-payments', async ({ query }) => {
  await ready;
  const invoiceId = query.invoice_id;
  return {
    payments:
      invoiceId === undefined
        ? payments
        : payments.filter((payment) => String(payment.invoice_id) === String(invoiceId)),
  };
});

mock('POST', '/api/invoice-payments', async ({ body }) => {
  await ready;
  if (typeof body !== 'object' || body === null) mockError(422, 'Expected a JSON body');
  const input = body as Record<string, unknown>;
  const invoiceId = input.invoice_id;
  if (typeof invoiceId !== 'number' || !Number.isInteger(invoiceId))
    mockError(422, 'invoice_id must be an invoice id');
  const amount = input.amount_paise;
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0)
    mockError(422, 'Enter the amount received');
  const method = input.method as PaymentMethod;
  if (!METHODS.includes(method)) mockError(422, 'Pick how they paid');
  const paidOn = text(input.paid_on);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) mockError(422, 'paid_on must be a date');

  const payment: InvoicePaymentDto = {
    id: newId(),
    invoice_id: invoiceId,
    amount_paise: amount,
    method,
    reference: text(input.reference),
    paid_on: paidOn,
    note: text(input.note),
    recorded_by: currentUserId(),
    created_at: new Date().toISOString(),
  };
  payments.unshift(payment);
  await persist();
  return { payment };
});

mock('DELETE', '/api/invoice-payments/:id', async ({ params }) => {
  await ready;
  const index = payments.findIndex((payment) => String(payment.id) === params.id);
  if (index < 0) mockError(404, 'Payment not found');
  payments.splice(index, 1);
  await persist();
  return undefined;
});
