import { http } from '@/services';

import type { Advance, AdvanceCreateDto, AdvanceDto } from '../types';

/** Mocked (src/mocks/handlers/advances.ts) until the API records advances. */
const BASE = '/api/advances';

export function toAdvance(dto: AdvanceDto): Advance {
  return {
    id: String(dto.id),
    contactId: String(dto.contact_id),
    enquirySeq: dto.enquiry_seq,
    quoteId: dto.quote_id === null ? null : String(dto.quote_id),
    against: dto.against,
    invoiceId:
      dto.invoice_id === null || dto.invoice_id === undefined ? null : String(dto.invoice_id),
    amountPaise: dto.amount_paise,
    method: dto.method,
    reference: dto.reference,
    paidOn: dto.paid_on,
    note: dto.note,
    recordedBy: dto.recorded_by === null ? null : String(dto.recorded_by),
    createdAt: dto.created_at,
  };
}

export async function fetchAdvances(signal?: AbortSignal): Promise<Advance[]> {
  const response = await http.get<{ advances: AdvanceDto[] | null }>(BASE, { signal });
  return (response.advances ?? []).map(toAdvance);
}

export async function recordAdvance(body: AdvanceCreateDto): Promise<Advance> {
  const response = await http.post<{ advance: AdvanceDto }>(BASE, body);
  return toAdvance(response.advance);
}

/** Undoes an advance recorded by mistake. */
export async function deleteAdvance(id: string): Promise<void> {
  await http.delete(`${BASE}/${encodeURIComponent(id)}`);
}
