import type { CustomFieldDefinition } from '@/features/companies';

import { newId } from '../db';
import { loadValue, saveValue } from '../persist';
import { mock, mockError } from '../router';

/**
 * User-defined contact fields and their values. The Go API has no columns for them yet, so
 * both the definitions and each contact's values live here (persisted across reloads).
 */
const STORAGE_KEY = 'contact-fields';

type FieldValue = string | boolean;

interface Store {
  fields: CustomFieldDefinition[];
  /** contact id → field id → value */
  values: Record<string, Record<string, FieldValue>>;
}

let store: Store = { fields: [], values: {} };

const ready: Promise<void> = (async () => {
  const saved = await loadValue<Store>(STORAGE_KEY);
  if (saved) store = saved;
})();

const persist = () => saveValue(STORAGE_KEY, store);

mock('GET', '/api/contact-fields', async () => {
  await ready;
  return { fields: store.fields };
});

mock('POST', '/api/contact-fields', async ({ body }) => {
  await ready;
  const input = body as Partial<CustomFieldDefinition> | null;
  const label = input?.label?.trim();
  if (!label) mockError(400, 'label is required');
  const id =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || `field_${String(newId())}`;
  if (store.fields.some((field) => field.id === id))
    mockError(409, 'A field with this name already exists');
  const field: CustomFieldDefinition = { id, label, type: input?.type ?? 'text' };
  store.fields.push(field);
  await persist();
  return { field };
});

mock('DELETE', '/api/contact-fields/:id', async ({ params }) => {
  await ready;
  const id = params.id ?? '';
  if (!store.fields.some((field) => field.id === id)) mockError(404, 'Field not found');
  store.fields = store.fields.filter((field) => field.id !== id);
  store.values = Object.fromEntries(
    Object.entries(store.values).map(([contactId, values]) => [
      contactId,
      Object.fromEntries(Object.entries(values).filter(([fieldId]) => fieldId !== id)),
    ]),
  );
  await persist();
  return { message: 'Field deleted' };
});

mock('GET', '/api/contact-field-values', async () => {
  await ready;
  return { values: store.values };
});

mock('PUT', '/api/contact-field-values/:contactId', async ({ params, body }) => {
  await ready;
  if (typeof body !== 'object' || body === null) mockError(422, 'Expected a JSON body');
  const known = new Set(store.fields.map((field) => field.id));
  const values = Object.fromEntries(
    Object.entries(body as Record<string, unknown>).filter(
      (entry): entry is [string, FieldValue] =>
        known.has(entry[0]) && (typeof entry[1] === 'string' || typeof entry[1] === 'boolean'),
    ),
  );
  store.values[params.contactId ?? ''] = values;
  await persist();
  return { values };
});
