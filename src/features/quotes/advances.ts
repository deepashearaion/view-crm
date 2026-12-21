import type { Advance, Quote } from './types';

/** One lead, by contact and lead number (#1, #2, …). */
export const leadKey = (contactId: string, seq: number) => `${contactId}#${String(seq)}`;

/** The advances taken on one lead: against the lead itself or any of its quotes. */
export function advancesForLead(
  advances: readonly Advance[],
  contactId: string,
  seq: number,
): Advance[] {
  return advances.filter(
    (advance) => advance.contactId === contactId && advance.enquirySeq === seq,
  );
}

/**
 * How much advance counts towards each invoice, in paise. An advance against a quote goes to
 * that quote's invoice. An advance against a lead goes to the lead's first invoiced quote, so it
 * is never counted twice. Advances whose quote has no invoice yet count nowhere.
 */
export function advancesByInvoice(
  quotes: readonly Quote[],
  advances: readonly Advance[],
): Map<string, number> {
  const byId = new Map(quotes.map((quote) => [quote.id, quote]));
  const firstInvoiced = new Map<string, Quote>();
  for (const quote of quotes) {
    if (!quote.invoiceId || !quote.contactId || quote.enquirySeq === null) continue;
    const key = leadKey(quote.contactId, quote.enquirySeq);
    const current = firstInvoiced.get(key);
    if (!current || quote.createdAt < current.createdAt) firstInvoiced.set(key, quote);
  }

  const result = new Map<string, number>();
  for (const advance of advances) {
    // Taken while creating an invoice: it belongs to that invoice.
    if (advance.invoiceId) {
      result.set(advance.invoiceId, (result.get(advance.invoiceId) ?? 0) + advance.amountPaise);
      continue;
    }
    const quote =
      advance.against === 'quote' && advance.quoteId
        ? byId.get(advance.quoteId)
        : firstInvoiced.get(leadKey(advance.contactId, advance.enquirySeq));
    if (!quote?.invoiceId) continue;
    result.set(quote.invoiceId, (result.get(quote.invoiceId) ?? 0) + advance.amountPaise);
  }
  return result;
}
