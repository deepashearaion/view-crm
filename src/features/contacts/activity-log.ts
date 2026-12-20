import type { CALL_TEXT_SOURCE_IDS } from './schemas';
import type { Activity, ActivityFormOutput, ActivityRequest } from './types';

export type CallTextSource = (typeof CALL_TEXT_SOURCE_IDS)[number];

/**
 * How each call / text source is stored. The timeline API knows only note, call and email, so
 * WhatsApp and SMS are notes whose summary names the source. The summary is how they are found
 * again (see callTextSourceOf).
 */
export const CALL_TEXT_SOURCES: readonly {
  value: CallTextSource;
  label: string;
  kind: ActivityRequest['kind'];
  summary: string;
}[] = [
  { value: 'call', label: 'Call', kind: 'call', summary: 'Call' },
  { value: 'whatsapp', label: 'WhatsApp', kind: 'note', summary: 'WhatsApp' },
  { value: 'sms', label: 'SMS', kind: 'note', summary: 'SMS' },
  { value: 'email', label: 'Email', kind: 'email', summary: 'Email' },
];

/** The request for a logged note or call / text. */
export function toActivityRequest(values: ActivityFormOutput): ActivityRequest {
  if (values.kind === 'note') return { kind: 'note', body: values.notes };
  const source = CALL_TEXT_SOURCES.find((entry) => entry.value === values.source);
  const request: ActivityRequest = {
    kind: source?.kind ?? 'call',
    summary: source?.summary ?? 'Call',
    body: values.notes,
  };
  if (values.occurredAt) request.occurred_at = values.occurredAt.toISOString();
  return request;
}

/**
 * The call / text source of a timeline entry, or null when it isn't one. Calls, emails and
 * inbound messages count, and so do notes logged as WhatsApp or SMS.
 */
export function callTextSourceOf(activity: Activity): CallTextSource | 'message' | null {
  if (activity.kind === 'call') return 'call';
  if (activity.kind === 'email') return 'email';
  if (activity.kind === 'message') return 'message';
  if (activity.kind === 'note') {
    const source = CALL_TEXT_SOURCES.find(
      (entry) => entry.kind === 'note' && entry.summary === activity.summary,
    );
    return source?.value ?? null;
  }
  return null;
}
