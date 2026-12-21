import type { EnquiryDto, EnquiryStatus } from '@/features/contacts';

import { currentUserId, newId, reserveIds } from '../db';
import { loadValue, saveValue } from '../persist';
import { mock, mockError } from '../router';

/**
 * Lead enquiries: every time someone asks, one record numbered per contact (#1, #2, …).
 * The Go API merges a repeat lead into its contact and keeps no separate record, so the
 * enquiries live here until it does.
 */
const STORAGE_KEY = 'lead-enquiries';
const STATUSES: EnquiryStatus[] = ['new', 'follow_up', 'quoted', 'won', 'lost'];

let enquiries: EnquiryDto[] = [];

const ready: Promise<void> = (async () => {
  const saved = await loadValue<EnquiryDto[]>(STORAGE_KEY);
  if (!saved) return;
  enquiries = saved;
  reserveIds(saved.map((enquiry) => enquiry.id));
})();

const persist = () => saveValue(STORAGE_KEY, enquiries);

function record(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null) mockError(422, 'Expected a JSON body');
  return body as Record<string, unknown>;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

function status(value: unknown, fallback: EnquiryStatus): EnquiryStatus {
  if (value === undefined) return fallback;
  if (!STATUSES.includes(value as EnquiryStatus)) mockError(422, 'Unknown status');
  return value as EnquiryStatus;
}

mock('GET', '/api/lead-enquiries', async () => {
  await ready;
  return { enquiries };
});

mock('POST', '/api/lead-enquiries', async ({ body }) => {
  await ready;
  const input = record(body);
  const contactId = input.contact_id;
  if (typeof contactId !== 'number' || !Number.isInteger(contactId) || contactId <= 0)
    mockError(422, 'contact_id must be a contact id');
  const own = enquiries.filter((enquiry) => enquiry.contact_id === contactId);

  let seq: number;
  if (input.seq === 1) {
    // Saving a first enquiry that so far existed only as the contact record.
    if (own.some((enquiry) => enquiry.seq === 1))
      mockError(409, 'This contact’s first enquiry is already saved');
    seq = 1;
  } else {
    // A merged lead follows the contact's first enquiry even when that one was never stored.
    const highest = Math.max(input.existing_contact === true ? 1 : 0, ...own.map((e) => e.seq));
    seq = highest + 1;
  }

  const now = new Date().toISOString();
  const createdAt =
    typeof input.created_at === 'string' && !Number.isNaN(Date.parse(input.created_at))
      ? input.created_at
      : now;
  const ownerId = input.owner_id;
  const enquiry: EnquiryDto = {
    id: newId(),
    contact_id: contactId,
    seq,
    status: status(input.status, 'new'),
    need: text(input.need),
    source: text(input.source),
    channel: text(input.channel),
    message: text(input.message),
    notes: text(input.notes),
    // An explicit null keeps the lead unassigned; only a missing owner defaults to the caller.
    owner_id: typeof ownerId === 'number' ? ownerId : ownerId === null ? null : currentUserId(),
    lost_reason: text(input.lost_reason),
    created_at: createdAt,
    updated_at: now,
  };
  enquiries.unshift(enquiry);
  await persist();
  return { enquiry };
});

mock('PATCH', '/api/lead-enquiries/:id', async ({ params, body }) => {
  await ready;
  const enquiry = enquiries.find((item) => String(item.id) === params.id);
  if (!enquiry) mockError(404, 'Enquiry not found');
  const input = record(body);
  enquiry.status = status(input.status, enquiry.status);
  if ('need' in input) enquiry.need = text(input.need);
  if ('notes' in input) enquiry.notes = text(input.notes);
  if ('lost_reason' in input) enquiry.lost_reason = text(input.lost_reason);
  if ('owner_id' in input) {
    const ownerId = input.owner_id;
    if (ownerId !== null && (typeof ownerId !== 'number' || !Number.isInteger(ownerId)))
      mockError(422, 'owner_id must be a user id or null');
    enquiry.owner_id = ownerId;
  }
  if (enquiry.status !== 'lost') enquiry.lost_reason = '';
  enquiry.updated_at = new Date().toISOString();
  await persist();
  return { enquiry };
});
