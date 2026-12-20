import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { deleteAdvance, fetchAdvances, recordAdvance } from '../api/advances';
import { advancesByInvoice } from '../advances';
import { advanceKeys } from '../constants';

import { useQuotes } from './use-quotes';

export function useAdvances(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: advanceKeys.list(),
    queryFn: ({ signal }) => fetchAdvances(signal),
    enabled: options.enabled,
  });
}

export function useRecordAdvance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: recordAdvance,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: advanceKeys.all }),
  });
}

export function useDeleteAdvance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteAdvance,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: advanceKeys.all }),
  });
}

/** invoice id → advance (paise) that counts towards it. Undefined until both lists load. */
export function useInvoiceAdvances(options: { enabled?: boolean } = {}) {
  const quotes = useQuotes(options);
  const advances = useAdvances(options);
  return useMemo(
    () =>
      quotes.data && advances.data ? advancesByInvoice(quotes.data, advances.data) : undefined,
    [quotes.data, advances.data],
  );
}
