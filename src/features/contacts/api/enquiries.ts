import { http } from '@/services';

import type {
  Contact,
  Enquiry,
  EnquiryCreateDto,
  EnquiryDto,
  EnquiryPatchDto,
  EnquiryStatus,
  LifecycleStage,
} from '../types';

const BASE = '/api/lead-enquiries';

export function toEnquiry(dto: EnquiryDto): Enquiry {
  return {
    id: String(dto.id),
    contactId: String(dto.contact_id),
    seq: dto.seq,
    status: dto.status,
    need: dto.need,
    source: dto.source,
    channel: dto.channel,
    message: dto.message,
    notes: dto.notes,
    ownerId: dto.owner_id === null ? null : String(dto.owner_id),
    lostReason: dto.lost_reason,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
    virtual: false,
  };
}

export async function fetchEnquiries(signal?: AbortSignal): Promise<Enquiry[]> {
  const response = await http.get<{ enquiries: EnquiryDto[] }>(BASE, { signal });
  return response.enquiries.map(toEnquiry);
}

export async function createEnquiry(body: EnquiryCreateDto): Promise<Enquiry> {
  const response = await http.post<{ enquiry: EnquiryDto }>(BASE, body);
  return toEnquiry(response.enquiry);
}

export async function patchEnquiry(id: string, body: EnquiryPatchDto): Promise<Enquiry> {
  const response = await http.patch<{ enquiry: EnquiryDto }>(
    `${BASE}/${encodeURIComponent(id)}`,
    body,
  );
  return toEnquiry(response.enquiry);
}

/** The first enquiry's status, read from where the contact is in the funnel. */
const STATUS_FROM_STAGE: Record<LifecycleStage, EnquiryStatus> = {
  lead: 'new',
  mql: 'follow_up',
  sql: 'follow_up',
  opportunity: 'follow_up',
  customer: 'won',
  lost: 'lost',
};

/** A contact's first enquiry when none is stored: the contact record is that first enquiry. */
export function firstEnquiryFrom(contact: Contact): Enquiry {
  return {
    id: `c${contact.id}`,
    contactId: contact.id,
    seq: 1,
    status: STATUS_FROM_STAGE[contact.lifecycleStage],
    need: contact.destination,
    source: contact.source,
    channel: '',
    message: '',
    notes: contact.notes,
    ownerId: contact.leadOwnerId,
    lostReason: '',
    createdAt: contact.createdAt,
    updatedAt: contact.updatedAt,
    virtual: true,
  };
}

/**
 * Every enquiry, numbered per contact. Contacts without a stored first enquiry get one from the
 * contact record, so a repeat enquiry is always #2 or later. Enquiries of unknown contacts
 * (deleted, or not visible to this user) are left out.
 */
export function allEnquiries(contacts: readonly Contact[], stored: readonly Enquiry[]): Enquiry[] {
  const byContact = new Map<string, Enquiry[]>();
  for (const enquiry of stored) {
    const list = byContact.get(enquiry.contactId) ?? [];
    list.push(enquiry);
    byContact.set(enquiry.contactId, list);
  }
  const result: Enquiry[] = [];
  for (const contact of contacts) {
    const own = byContact.get(contact.id) ?? [];
    if (!own.some((enquiry) => enquiry.seq === 1)) result.push(firstEnquiryFrom(contact));
    result.push(...own);
  }
  return result;
}
