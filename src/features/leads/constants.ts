import type { EnquiryStatus, LeadRequest } from '@/features/contacts';

export type LeadChannel = NonNullable<LeadRequest['channel']>;

export const LEAD_CHANNELS: readonly { value: LeadChannel; label: string }[] = [
  { value: 'manual', label: 'Manual entry' },
  { value: 'phone', label: 'Phone call' },
  { value: 'email', label: 'Email' },
  { value: 'web_form', label: 'Web form' },
  { value: 'api', label: 'API' },
];

/** Status tabs for the leads list. Open = new, follow-up or quoted. */
export type LeadTab = 'open' | EnquiryStatus | 'all';

export const LEAD_TABS: readonly { value: LeadTab; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'new', label: 'New' },
  { value: 'follow_up', label: 'Follow-up' },
  { value: 'quoted', label: 'Quoted' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
  { value: 'all', label: 'All' },
];

export const OPEN_LEAD_STATUSES: readonly EnquiryStatus[] = ['new', 'follow_up', 'quoted'];

/** Status changes offered from the row menu. Lost has its own item. */
export const STATUS_MOVES: readonly { status: EnquiryStatus; label: string }[] = [
  { status: 'new', label: 'Move back to new' },
  { status: 'follow_up', label: 'Mark as follow-up' },
  { status: 'quoted', label: 'Mark as quoted' },
  { status: 'won', label: 'Mark as won' },
];
