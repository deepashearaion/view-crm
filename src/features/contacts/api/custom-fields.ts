import type { CustomFieldDefinition } from '@/features/companies';
import { http } from '@/services';

import type { ContactFieldValue, ContactFieldValues } from '../types';

/** User-defined contact fields (the "customize columns" feature). */
export async function fetchContactFields(signal?: AbortSignal): Promise<CustomFieldDefinition[]> {
  const response = await http.get<{ fields: CustomFieldDefinition[] }>('/api/contact-fields', {
    signal,
  });
  return response.fields;
}

export async function createContactField(
  body: Pick<CustomFieldDefinition, 'label' | 'type'>,
): Promise<CustomFieldDefinition> {
  const response = await http.post<{ field: CustomFieldDefinition }>('/api/contact-fields', body);
  return response.field;
}

export async function deleteContactField(id: string): Promise<void> {
  await http.delete(`/api/contact-fields/${encodeURIComponent(id)}`);
}

export async function fetchContactFieldValues(signal?: AbortSignal): Promise<ContactFieldValues> {
  const response = await http.get<{ values: ContactFieldValues }>('/api/contact-field-values', {
    signal,
  });
  return response.values;
}

/** Replaces one contact's custom field values. */
export async function saveContactFieldValues(
  contactId: string,
  values: Record<string, ContactFieldValue>,
): Promise<Record<string, ContactFieldValue>> {
  const response = await http.put<{ values: Record<string, ContactFieldValue> }>(
    `/api/contact-field-values/${encodeURIComponent(contactId)}`,
    values,
  );
  return response.values;
}
