import { paths } from '@/routes/paths';

import type { QuoteKind } from './types';

/** Opens the quote form, optionally for a contact and one of their leads. */
export function newQuoteHref(
  kind: QuoteKind,
  options: { contactId?: string; enquiryId?: string } = {},
): string {
  const params = new URLSearchParams({ kind });
  if (options.contactId) params.set('contact', options.contactId);
  if (options.enquiryId) params.set('lead', options.enquiryId);
  return `${paths.quotationsNew}?${params.toString()}`;
}
