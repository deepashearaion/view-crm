import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAccess } from '@/features/auth';

import {
  createQuote,
  decideQuote,
  fetchQuotes,
  linkQuoteInvoice,
  updateQuote,
} from '../api/quotes';
import { quoteKeys } from '../constants';
import type { Quote, QuoteDecision, QuoteDecisionDto, QuotePatchDto } from '../types';

export function useQuotes(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: quoteKeys.list(),
    queryFn: ({ signal }) => fetchQuotes(signal),
    enabled: options.enabled,
  });
}

/** Puts a changed quote into the cached list so every screen updates at once. */
function useUpsert() {
  const queryClient = useQueryClient();
  return (quote: Quote) => {
    queryClient.setQueryData<Quote[]>(quoteKeys.list(), (list) =>
      list
        ? list.some((item) => item.id === quote.id)
          ? list.map((item) => (item.id === quote.id ? quote : item))
          : [quote, ...list]
        : [quote],
    );
  };
}

export function useCreateQuote() {
  const upsert = useUpsert();
  return useMutation({ mutationFn: createQuote, onSuccess: upsert });
}

export function useUpdateQuote() {
  const upsert = useUpsert();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: QuotePatchDto }) => updateQuote(id, body),
    onSuccess: upsert,
  });
}

export function useDecideQuote() {
  const upsert = useUpsert();
  return useMutation({
    mutationFn: ({
      id,
      decision,
      body,
    }: {
      id: string;
      decision: QuoteDecision;
      body?: QuoteDecisionDto;
    }) => decideQuote(id, decision, body),
    onSuccess: upsert,
  });
}

export function useLinkQuoteInvoice() {
  const upsert = useUpsert();
  return useMutation({
    mutationFn: ({ quoteId, invoiceId }: { quoteId: string; invoiceId: string }) =>
      linkQuoteInvoice(quoteId, invoiceId),
    onSuccess: upsert,
  });
}

/**
 * Who approves requested quotes: admins, meaning people who may change company settings.
 * This only shows or hides buttons; the server must enforce it too.
 */
export function useCanApproveQuotes(): boolean {
  const access = useAccess();
  return access.ready && access.can('settings', 'edit');
}
