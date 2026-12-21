import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { allEnquiries, createEnquiry, fetchEnquiries, patchEnquiry } from '../api/enquiries';
import { enquiryKeys } from '../constants';
import type { Enquiry, EnquiryPatchDto } from '../types';

import { useContacts } from './use-contacts';

/** Stored enquiries only. Prefer useLeadEnquiries, which adds each contact's first one. */
export function useStoredEnquiries() {
  return useQuery({
    queryKey: enquiryKeys.list(),
    queryFn: ({ signal }) => fetchEnquiries(signal),
  });
}

/** Every lead: one row per enquiry, numbered per contact (#1, #2, …). */
export function useLeadEnquiries() {
  const contacts = useContacts();
  const stored = useStoredEnquiries();
  const data = useMemo(
    () => (contacts.data ? allEnquiries(contacts.data, stored.data ?? []) : undefined),
    [contacts.data, stored.data],
  );
  return {
    data,
    contacts: contacts.data,
    isPending: contacts.isPending || stored.isPending,
    error: contacts.error ?? stored.error,
    refetch: () => {
      void contacts.refetch();
      void stored.refetch();
    },
  };
}

/** Changes an enquiry. A first enquiry known only from its contact is saved first. */
export function useUpdateEnquiry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ enquiry, patch }: { enquiry: Enquiry; patch: EnquiryPatchDto }) =>
      enquiry.virtual
        ? createEnquiry({
            contact_id: Number(enquiry.contactId),
            existing_contact: false,
            seq: 1,
            status: patch.status ?? enquiry.status,
            need: patch.need ?? enquiry.need,
            source: enquiry.source,
            notes: patch.notes ?? enquiry.notes,
            owner_id:
              patch.owner_id !== undefined
                ? patch.owner_id
                : enquiry.ownerId === null
                  ? null
                  : Number(enquiry.ownerId),
            lost_reason: patch.lost_reason ?? '',
            created_at: enquiry.createdAt,
          })
        : patchEnquiry(enquiry.id, patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: enquiryKeys.all }),
  });
}
