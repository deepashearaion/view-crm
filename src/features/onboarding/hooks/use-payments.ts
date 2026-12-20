import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { deletePayment, fetchPayments, recordPayment } from '../api/payments';
import { paymentKeys } from '../constants';

/** Every payment received (all invoices); filter by invoice on the client. */
export function usePayments(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: paymentKeys.list(),
    queryFn: ({ signal }) => fetchPayments(signal),
    enabled: options.enabled,
  });
}

export function useRecordPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: recordPayment,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: paymentKeys.all }),
  });
}

export function useDeletePayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deletePayment,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: paymentKeys.all }),
  });
}
