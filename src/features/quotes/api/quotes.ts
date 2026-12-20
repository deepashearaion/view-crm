import { http } from '@/services';

import { NO_OVERALL_DISCOUNT, quoteTotals } from '../totals';
import type {
  OverallDiscount,
  Quote,
  QuoteCreateDto,
  QuoteDecision,
  QuoteDecisionDto,
  QuoteDto,
  QuoteLine,
  QuoteLineDto,
  QuotePatchDto,
} from '../types';

const BASE = '/api/quotes';
const id = (value: number | null) => (value === null ? null : String(value));

export function toQuoteLine(dto: QuoteLineDto): QuoteLine {
  return {
    productId: id(dto.product_id),
    description: dto.description,
    quantity: dto.quantity,
    unitPrice: dto.unit_price,
    discountPercent: dto.discount_percent,
    taxPercent: dto.tax_percent,
  };
}

export function toQuoteLineDto(line: QuoteLine): QuoteLineDto {
  return {
    product_id: line.productId === null ? null : Number(line.productId),
    description: line.description,
    quantity: line.quantity,
    unit_price: line.unitPrice,
    discount_percent: line.discountPercent,
    tax_percent: line.taxPercent,
  };
}

export function toQuote(dto: QuoteDto): Quote {
  const lines = dto.lines.map(toQuoteLine);
  const overallDiscount: OverallDiscount = {
    type: dto.overall_discount_type ?? NO_OVERALL_DISCOUNT.type,
    value: dto.overall_discount_value ?? NO_OVERALL_DISCOUNT.value,
  };
  return {
    id: String(dto.id),
    number: dto.number,
    kind: dto.kind,
    status: dto.status,
    contactId: id(dto.contact_id),
    enquiryId: dto.enquiry_id,
    enquirySeq: dto.enquiry_seq,
    title: dto.title,
    lines,
    overallDiscount,
    notes: dto.notes,
    requestNote: dto.request_note,
    validUntil: dto.valid_until,
    createdBy: id(dto.created_by),
    decidedBy: id(dto.decided_by),
    decidedAt: dto.decided_at,
    decisionNote: dto.decision_note,
    sentAt: dto.sent_at,
    sentVia: dto.sent_via,
    answeredAt: dto.answered_at,
    answerNote: dto.answer_note,
    invoiceId: id(dto.invoice_id ?? null),
    history: dto.history.map((event) => ({ ...event, by: id(event.by) })),
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
    total: quoteTotals(lines, overallDiscount).total,
  };
}

export async function fetchQuotes(signal?: AbortSignal): Promise<Quote[]> {
  const response = await http.get<{ quotes: QuoteDto[] }>(BASE, { signal });
  return response.quotes.map(toQuote);
}

export async function createQuote(body: QuoteCreateDto): Promise<Quote> {
  const response = await http.post<{ quote: QuoteDto }>(BASE, body);
  return toQuote(response.quote);
}

export async function updateQuote(quoteId: string, body: QuotePatchDto): Promise<Quote> {
  const response = await http.patch<{ quote: QuoteDto }>(
    `${BASE}/${encodeURIComponent(quoteId)}`,
    body,
  );
  return toQuote(response.quote);
}

/** Approve, reject, send, accept or decline. */
export async function decideQuote(
  quoteId: string,
  decision: QuoteDecision,
  body: QuoteDecisionDto = {},
): Promise<Quote> {
  const response = await http.post<{ quote: QuoteDto }>(
    `${BASE}/${encodeURIComponent(quoteId)}/${decision}`,
    body,
  );
  return toQuote(response.quote);
}

/** Records the invoice raised from an accepted quote, so it isn't raised twice. */
export async function linkQuoteInvoice(quoteId: string, invoiceId: string): Promise<Quote> {
  const response = await http.post<{ quote: QuoteDto }>(
    `${BASE}/${encodeURIComponent(quoteId)}/invoice`,
    { invoice_id: Number(invoiceId) },
  );
  return toQuote(response.quote);
}
