import { useCallback } from 'react';

import type { Contact } from '../types';

import {
  useContactFields,
  useContactFieldValues,
  useCreateContactField,
  useSaveContactFieldValues,
} from './use-contact-fields';

const isCityLabel = (label: string) => label.trim().toLowerCase() === 'city';

/**
 * A contact's city. The contact API has no city column, so it lives in the user-defined contact
 * field labelled "City", which is added the first time a city is saved.
 */
export function useContactCity() {
  const { data: fields } = useContactFields();
  const { data: values } = useContactFieldValues();
  const createField = useCreateContactField();
  const saveValues = useSaveContactFieldValues();
  const field = fields?.find((entry) => isCityLabel(entry.label));

  const cityOf = useCallback(
    (contactId: string): string => {
      if (!field) return '';
      const value = values?.[contactId]?.[field.id];
      return typeof value === 'string' ? value : '';
    },
    [field, values],
  );

  /** Saves the city, keeping the contact's other custom field values. */
  const saveCity = useCallback(
    async (contactId: string, city: string) => {
      const trimmed = city.trim();
      if (!trimmed && !field) return;
      const target = field ?? (await createField.mutateAsync({ label: 'City', type: 'text' }));
      const own = Object.fromEntries(
        Object.entries(values?.[contactId] ?? {}).filter(([id]) => id !== target.id),
      );
      if (trimmed) own[target.id] = trimmed;
      await saveValues.mutateAsync({ contactId, values: own });
    },
    [field, values, createField, saveValues],
  );

  return { cityOf, saveCity };
}

/** The last ten digits of a phone number, so +91 98765 43210 and 9876543210 match. */
export const phoneKey = (phone: string) => phone.replace(/\D/g, '').slice(-10);

/** The contact who already has this mobile (or alternate) number, if any. */
export function contactWithPhone(contacts: readonly Contact[], phone: string): Contact | undefined {
  const key = phoneKey(phone);
  if (key.length < 7) return undefined;
  return contacts.find(
    (contact) =>
      (contact.mobile && phoneKey(contact.mobile) === key) ||
      (contact.alternateMobile && phoneKey(contact.alternateMobile) === key),
  );
}
