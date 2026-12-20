import type { QuoteKind, QuoteStatus } from './types';

type BadgeVariant = 'ai' | 'warm' | 'decision' | 'human' | 'destructive' | 'secondary' | 'outline';

export const QUOTE_STATUSES: readonly {
  value: QuoteStatus;
  label: string;
  variant: BadgeVariant;
}[] = [
  { value: 'draft', label: 'Draft', variant: 'secondary' },
  { value: 'pending_approval', label: 'Waiting for approval', variant: 'warm' },
  { value: 'approved', label: 'Approved, not sent', variant: 'ai' },
  { value: 'rejected', label: 'Rejected', variant: 'destructive' },
  { value: 'sent', label: 'Sent', variant: 'decision' },
  { value: 'accepted', label: 'Accepted', variant: 'human' },
  { value: 'declined', label: 'Declined', variant: 'destructive' },
];

export const quoteStatusOf = (status: QuoteStatus) =>
  QUOTE_STATUSES.find((entry) => entry.value === status) ?? {
    value: status,
    label: status,
    variant: 'secondary' as const,
  };

export const QUOTE_KIND_LABELS: Record<QuoteKind, string> = {
  given: 'Given',
  requested: 'Requested',
};

/** Still open: not yet accepted, declined or rejected. */
export const OPEN_STATUSES: readonly QuoteStatus[] = [
  'draft',
  'pending_approval',
  'approved',
  'sent',
];

/** Statuses in which the lines and details can still change. */
export const EDITABLE_STATUSES: readonly QuoteStatus[] = ['draft', 'pending_approval'];

/** A sent quote with no answer after this many days needs a follow-up. */
export const NO_ANSWER_DAYS = 3;

export const quoteKeys = {
  all: ['quotes'] as const,
  list: () => [...quoteKeys.all, 'list'] as const,
};

export const advanceKeys = {
  all: ['advances'] as const,
  list: () => [...advanceKeys.all, 'list'] as const,
};

export const ADVANCE_AGAINST_LABELS = {
  quote: 'Against the quote',
  lead: 'Against the lead',
} as const;
