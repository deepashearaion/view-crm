import type { AdvanceDto, AdvanceMethod } from '@/features/quotes';

import { currentUserId, newId, reserveIds } from '../db';
import { loadValue, saveValue } from '../persist';
import { mock, mockError } from '../router';

/**
 * Advances: money taken before the invoice, against a quote or a lead. Mocked until the API
 * records them. The invoice balance subtracts them (see features/quotes/advances.ts).
 */
const STORAGE_KEY = 'advances';
const METHODS: AdvanceMethod[] = ['cash', 'upi', 'bank_transfer', 'cheque', 'card', 'other'];

let advances: AdvanceDto[] = [];

const ready: Promise<void> = (async () => {
  const saved = await loadValue<AdvanceDto[]>(STORAGE_KEY);
  if (!saved) return;
  advances = saved;
  reserveIds(saved.map((advance) => advance.id));
})();

const persist = () => saveValue(STORAGE_KEY, advances);

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const positiveInt = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

mock('GET', '/api/advances', async () => {
  await ready;
  return { advances };
});

mock('POST', '/api/advances', async ({ body }) => {
  await ready;
  if (typeof body !== 'object' || body === null) mockError(422, 'Expected a JSON body');
  const input = body as Record<string, unknown>;
  if (!positiveInt(input.contact_id)) mockError(422, 'contact_id must be a contact id');
  if (!positiveInt(input.enquiry_seq)) mockError(422, 'enquiry_seq must be a lead number');
  const against = input.against;
  if (against !== 'quote' && against !== 'lead') mockError(422, 'Pick quote or lead');
  if (against === 'quote' && !positiveInt(input.quote_id)) mockError(422, 'Pick the quote');
  if (!positiveInt(input.amount_paise)) mockError(422, 'Enter the advance amount');
  const method = input.method as AdvanceMethod;
  if (!METHODS.includes(method)) mockError(422, 'Pick how they paid');
  const paidOn = text(input.paid_on);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) mockError(422, 'paid_on must be a date');

  const advance: AdvanceDto = {
    id: newId(),
    contact_id: input.contact_id as number,
    enquiry_seq: input.enquiry_seq as number,
    quote_id: against === 'quote' ? (input.quote_id as number) : null,
    against,
    invoice_id: positiveInt(input.invoice_id) ? (input.invoice_id as number) : null,
    amount_paise: input.amount_paise as number,
    method,
    reference: method === 'cash' ? '' : text(input.reference),
    paid_on: paidOn,
    note: text(input.note),
    recorded_by: currentUserId(),
    created_at: new Date().toISOString(),
  };
  advances.unshift(advance);
  await persist();
  return { advance };
});

mock('DELETE', '/api/advances/:id', async ({ params }) => {
  await ready;
  const index = advances.findIndex((advance) => String(advance.id) === params.id);
  if (index < 0) mockError(404, 'Advance not found');
  advances.splice(index, 1);
  await persist();
  return undefined;
});
