import { http } from '@/services';

import type { InvoicePayment, InvoicePaymentCreateDto, InvoicePaymentDto } from '../types';

/** Mocked (src/mocks/handlers/payments.ts) until the invoice API records payments. */
const PAYMENTS = '/api/invoice-payments';

export function toInvoicePayment(dto: InvoicePaymentDto): InvoicePayment {
  return {
    id: String(dto.id),
    invoiceId: String(dto.invoice_id),
    amountPaise: dto.amount_paise,
    method: dto.method,
    reference: dto.reference,
    paidOn: dto.paid_on,
    note: dto.note,
    recordedBy: dto.recorded_by === null ? null : String(dto.recorded_by),
    createdAt: dto.created_at,
  };
}

/** GET /api/invoice-payments: every payment received, newest first. */
export async function fetchPayments(signal?: AbortSignal): Promise<InvoicePayment[]> {
  const response = await http.get<{ payments: InvoicePaymentDto[] | null }>(PAYMENTS, { signal });
  return (response.payments ?? []).map(toInvoicePayment);
}

/** POST /api/invoice-payments → the recorded payment. */
export async function recordPayment(body: InvoicePaymentCreateDto): Promise<InvoicePayment> {
  const response = await http.post<{ payment: InvoicePaymentDto }>(PAYMENTS, body);
  return toInvoicePayment(response.payment);
}

/** DELETE /api/invoice-payments/{id} → 204. Undoes a payment recorded by mistake. */
export async function deletePayment(id: string): Promise<void> {
  await http.delete(`${PAYMENTS}/${encodeURIComponent(id)}`);
}
