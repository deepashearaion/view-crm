import type {
  QuoteAction,
  QuoteDto,
  QuoteKind,
  QuoteLineDto,
  QuoteStatus,
} from '@/features/quotes';

import { currentUserId, newId, reserveIds } from '../db';
import { loadValue, saveValue } from '../persist';
import { mock, mockError } from '../router';

/**
 * Quotes, until the Go API serves them. Give a quote: draft → sent → accepted/declined.
 * Request a quote: waits for an admin to approve (or reject) before it can be sent.
 */
const STORAGE_KEY = 'quotes';
const KINDS: QuoteKind[] = ['given', 'requested'];

let quotes: QuoteDto[] = [];

const ready: Promise<void> = (async () => {
  const saved = await loadValue<QuoteDto[]>(STORAGE_KEY);
  if (!saved) return;
  quotes = saved;
  reserveIds(saved.map((quote) => quote.id));
})();

const persist = () => saveValue(STORAGE_KEY, quotes);

function record(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null) mockError(422, 'Expected a JSON body');
  return body as Record<string, unknown>;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const finite = (value: unknown, field: string, min: number, max = Number.POSITIVE_INFINITY) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    mockError(422, `${field} is invalid`);
  return value;
};

function lines(value: unknown): QuoteLineDto[] {
  if (!Array.isArray(value)) mockError(422, 'lines must be a list');
  return value.map((raw: unknown, index) => {
    const line = record(raw);
    const description = text(line.description);
    if (!description) mockError(422, `Line ${String(index + 1)} needs a description`);
    return {
      product_id: typeof line.product_id === 'number' ? line.product_id : null,
      description,
      quantity: finite(line.quantity, 'quantity', 0.001),
      unit_price: finite(line.unit_price, 'unit_price', 0),
      discount_percent: finite(line.discount_percent ?? 0, 'discount_percent', 0, 100),
      tax_percent: finite(line.tax_percent ?? 0, 'tax_percent', 0, 100),
    };
  });
}

/** The overall discount fields, checked. Missing means none. */
function overallDiscount(
  input: Record<string, unknown>,
): Pick<QuoteDto, 'overall_discount_type' | 'overall_discount_value'> {
  const type = input.overall_discount_type ?? 'amount';
  if (type !== 'amount' && type !== 'percent')
    mockError(422, 'overall_discount_type must be amount or percent');
  const value = finite(
    input.overall_discount_value ?? 0,
    'overall_discount_value',
    0,
    type === 'percent' ? 100 : Number.POSITIVE_INFINITY,
  );
  return { overall_discount_type: type, overall_discount_value: value };
}

function validUntil(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    mockError(422, 'valid_until must be a date');
  return value;
}

function find(id: string | undefined): QuoteDto {
  const quote = quotes.find((item) => String(item.id) === id);
  if (!quote) mockError(404, 'Quote not found');
  return quote;
}

function log(quote: QuoteDto, action: QuoteAction, note = '') {
  const at = new Date().toISOString();
  quote.history.push({ at, by: currentUserId(), action, note });
  quote.updated_at = at;
}

function nextNumber(): string {
  const highest = Math.max(0, ...quotes.map((quote) => Number(quote.number.slice(3)) || 0));
  return `QT-${String(highest + 1).padStart(4, '0')}`;
}

mock('GET', '/api/quotes', async () => {
  await ready;
  return { quotes };
});

mock('POST', '/api/quotes', async ({ body }) => {
  await ready;
  const input = record(body);
  const kind = input.kind as QuoteKind;
  if (!KINDS.includes(kind)) mockError(422, 'kind must be given or requested');
  const quoteLines = lines(input.lines ?? []);
  const requestNote = text(input.request_note);
  if (kind === 'given' && quoteLines.length === 0)
    mockError(422, 'Add at least one product or service');
  if (kind === 'requested' && quoteLines.length === 0 && !requestNote)
    mockError(422, 'Say what the customer needs, or add the products or services');
  const contactId = input.contact_id;
  if (contactId !== null && (typeof contactId !== 'number' || !Number.isInteger(contactId)))
    mockError(422, 'contact_id must be a contact id');

  const now = new Date().toISOString();
  const quote: QuoteDto = {
    id: newId(),
    number: nextNumber(),
    kind,
    status: kind === 'given' ? 'draft' : 'pending_approval',
    contact_id: contactId,
    enquiry_id: typeof input.enquiry_id === 'string' ? input.enquiry_id : null,
    enquiry_seq: typeof input.enquiry_seq === 'number' ? input.enquiry_seq : null,
    title: text(input.title) || 'Quote',
    lines: quoteLines,
    ...overallDiscount(input),
    notes: text(input.notes),
    request_note: requestNote,
    valid_until: validUntil(input.valid_until),
    created_by: currentUserId(),
    decided_by: null,
    decided_at: null,
    decision_note: '',
    sent_at: null,
    sent_via: '',
    answered_at: null,
    answer_note: '',
    invoice_id: null,
    history: [],
    created_at: now,
    updated_at: now,
  };
  log(quote, kind === 'given' ? 'created' : 'requested', requestNote);
  quotes.unshift(quote);
  await persist();
  return { quote };
});

const EDITABLE: QuoteStatus[] = ['draft', 'pending_approval'];

mock('PATCH', '/api/quotes/:id', async ({ params, body }) => {
  await ready;
  const quote = find(params.id);
  if (!EDITABLE.includes(quote.status))
    mockError(409, 'Only drafts and quotes waiting for approval can be changed');
  const input = record(body);
  if ('lines' in input) {
    const next = lines(input.lines);
    if (quote.kind === 'given' && next.length === 0)
      mockError(422, 'Add at least one product or service');
    quote.lines = next;
  }
  if ('overall_discount_type' in input || 'overall_discount_value' in input)
    Object.assign(quote, overallDiscount({ ...quote, ...input }));
  if ('title' in input) quote.title = text(input.title) || quote.title;
  if ('notes' in input) quote.notes = text(input.notes);
  if ('request_note' in input) quote.request_note = text(input.request_note);
  if ('valid_until' in input) quote.valid_until = validUntil(input.valid_until);
  if ('contact_id' in input) {
    const contactId = input.contact_id;
    if (contactId !== null && typeof contactId !== 'number')
      mockError(422, 'contact_id must be a contact id');
    quote.contact_id = contactId;
  }
  if ('enquiry_id' in input)
    quote.enquiry_id = typeof input.enquiry_id === 'string' ? input.enquiry_id : null;
  if ('enquiry_seq' in input)
    quote.enquiry_seq = typeof input.enquiry_seq === 'number' ? input.enquiry_seq : null;
  log(quote, 'edited');
  await persist();
  return { quote };
});

/** Links the invoice raised from an accepted quote. Registered before `/:decision`. */
mock('POST', '/api/quotes/:id/invoice', async ({ params, body }) => {
  await ready;
  const quote = find(params.id);
  if (quote.status !== 'accepted') mockError(409, 'Only an accepted quote can be invoiced');
  const invoiceId = record(body).invoice_id;
  if (typeof invoiceId !== 'number' || !Number.isInteger(invoiceId))
    mockError(422, 'invoice_id must be an invoice id');
  quote.invoice_id = invoiceId;
  log(quote, 'invoiced');
  await persist();
  return { quote };
});

/** Allowed moves: from which statuses, to which status. */
const MOVES = {
  approve: { from: ['pending_approval'], to: 'approved', action: 'approved' },
  reject: { from: ['pending_approval'], to: 'rejected', action: 'rejected' },
  send: { from: ['draft', 'approved'], to: 'sent', action: 'sent' },
  accept: { from: ['sent'], to: 'accepted', action: 'accepted' },
  decline: { from: ['sent'], to: 'declined', action: 'declined' },
} as const satisfies Record<
  string,
  { from: readonly QuoteStatus[]; to: QuoteStatus; action: QuoteAction }
>;

mock('POST', '/api/quotes/:id/:decision', async ({ params, body }) => {
  await ready;
  const quote = find(params.id);
  const move = MOVES[params.decision as keyof typeof MOVES] as
    (typeof MOVES)[keyof typeof MOVES] | undefined;
  if (!move) mockError(404, 'Unknown action');
  if (!(move.from as readonly QuoteStatus[]).includes(quote.status))
    mockError(409, `A quote that is ${quote.status.replace('_', ' ')} can’t be changed this way`);
  const input = body === undefined ? {} : record(body);
  const note = text(input.note);
  const now = new Date().toISOString();

  if ((move.to === 'approved' || move.to === 'sent') && quote.lines.length === 0)
    mockError(422, 'Add the products or services and their prices first');
  if (move.to === 'rejected' && !note) mockError(422, 'Say why it is rejected');

  if (move.to === 'approved' || move.to === 'rejected') {
    quote.decided_by = currentUserId();
    quote.decided_at = now;
    quote.decision_note = note;
  }
  if (move.to === 'sent') {
    quote.sent_at = now;
    quote.sent_via = text(input.via) || 'Other';
  }
  if (move.to === 'accepted' || move.to === 'declined') {
    quote.answered_at = now;
    quote.answer_note = note;
  }
  quote.status = move.to;
  log(quote, move.action, move.to === 'sent' ? quote.sent_via : note);
  await persist();
  return { quote };
});
