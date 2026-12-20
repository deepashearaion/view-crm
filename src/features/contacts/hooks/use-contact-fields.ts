import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { CustomFieldDefinition } from '@/features/companies';

import {
  createContactField,
  deleteContactField,
  fetchContactFields,
  fetchContactFieldValues,
  saveContactFieldValues,
} from '../api/custom-fields';
import { contactKeys } from '../constants';
import type { ContactFieldValue, ContactFieldValues } from '../types';

export function useContactFields() {
  return useQuery({
    queryKey: contactKeys.fields(),
    queryFn: ({ signal }) => fetchContactFields(signal),
    staleTime: 5 * 60_000,
  });
}

/** Every contact's custom field values, keyed by contact id. */
export function useContactFieldValues() {
  return useQuery({
    queryKey: contactKeys.fieldValues(),
    queryFn: ({ signal }) => fetchContactFieldValues(signal),
  });
}

export function useCreateContactField() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createContactField,
    onSuccess: (field) => {
      queryClient.setQueryData<CustomFieldDefinition[]>(contactKeys.fields(), (fields = []) => [
        ...fields,
        field,
      ]);
    },
  });
}

export function useDeleteContactField() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteContactField,
    onSuccess: (_result, id) => {
      queryClient.setQueryData<CustomFieldDefinition[]>(contactKeys.fields(), (fields = []) =>
        fields.filter((field) => field.id !== id),
      );
      void queryClient.invalidateQueries({ queryKey: contactKeys.fieldValues() });
    },
  });
}

export function useSaveContactFieldValues() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      contactId,
      values,
    }: {
      contactId: string;
      values: Record<string, ContactFieldValue>;
    }) => saveContactFieldValues(contactId, values),
    onSuccess: (values, { contactId }) => {
      queryClient.setQueryData<ContactFieldValues>(contactKeys.fieldValues(), (all = {}) => ({
        ...all,
        [contactId]: values,
      }));
    },
  });
}
