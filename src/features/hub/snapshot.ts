import { useMemo, useState } from 'react';

import { useAccess, useUserLookup } from '@/features/auth';
import { useLeadEnquiries, type Contact, type Enquiry } from '@/features/contacts';
import { createCallContactResolver, useCalls, type Call } from '@/features/extras';
import {
  useAllInvoices,
  usePayments,
  withBalances,
  type InvoicePayment,
  type InvoiceWithBalance,
} from '@/features/onboarding';
import {
  OPEN_STATUSES,
  useCanApproveQuotes,
  useInvoiceAdvances,
  useQuotes,
  type Quote,
} from '@/features/quotes';
import { useTasks, type Task } from '@/features/tasks';
import { rupeesToPaise } from '@/lib/format';

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

/** Lifecycle stages that still count as an open lead. */
const LEAD_STAGES = new Set<Contact['lifecycleStage']>(['lead', 'mql', 'sql']);

export const isOpenLead = (contact: Contact) => LEAD_STAGES.has(contact.lifecycleStage);

/** "12 min", "5 h", "3 days": how long something has waited, in plain words. */
export function formatSpan(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / MIN));
  if (minutes < 60) return `${String(minutes)} min`;
  if (minutes < 1440) return `${String(Math.round(minutes / 60))} h`;
  const days = Math.round(minutes / 1440);
  return `${String(days)} ${days === 1 ? 'day' : 'days'}`;
}

/** An issued, not-cancelled invoice with money still to collect (after recorded payments). */
export const isOwed = (invoice: InvoiceWithBalance) => invoice.balancePaise > 0;

/** Still owed and the due date has passed (IST day granularity is close enough for a nudge). */
export const isLate = (invoice: InvoiceWithBalance, now: number) =>
  isOwed(invoice) &&
  !!invoice.dueDate &&
  new Date(`${invoice.dueDate}T23:59:59+05:30`).getTime() < now;

export interface CrmSnapshot {
  now: number;
  contacts: Contact[];
  /** Every lead (enquiry), numbered per contact. */
  enquiries: Enquiry[];
  quotes: Quote[];
  tasks: Task[];
  /** Each invoice with what has been paid and what is still owed. */
  invoices: InvoiceWithBalance[];
  /** Money received against invoices, newest first. */
  payments: InvoicePayment[];
  calls: Call[];
  contactById: Map<string, Contact>;
  /** Largest open quote per contact, in paise, for "money at risk". */
  quoteValueByContact: Map<string, number>;
  /** Contacts with a lead that is still new or in follow-up (any lead number). */
  openLeadContactIds: Set<string>;
  /** Contacts with at least one call on record (linked or by phone number). */
  calledContactIds: Set<string>;
  userName: (id: string | null) => string;
  loading: boolean;
  /** Which sources failed, so pages can say what is missing instead of showing zeros. */
  failed: string[];
  canInvoices: boolean;
  /** May approve requested quotes (admins). */
  canApprove: boolean;
}

/**
 * Everything the hub pages (Home, Call / Text, Money, Ask AI) read, loaded once and shared through
 * the React Query cache. Each source only loads when the user may view it.
 */
export function useCrmSnapshot(): CrmSnapshot {
  const access = useAccess();
  const canInvoices = !access.ready || access.can('invoices', 'view');
  // Fixed for the page visit, so 'late' and 'waiting' don't shift between renders.
  const [now] = useState(() => Date.now());
  const {
    data: enquiryData,
    contacts: contactData,
    isPending: contactsPending,
    error: contactsError,
  } = useLeadEnquiries();
  const { data: quoteData, isPending: quotesPending, isError: quotesError } = useQuotes();
  const canApprove = useCanApproveQuotes();
  const { data: taskData, isPending: tasksPending, isError: tasksError } = useTasks();
  const {
    data: invoiceData,
    isPending: invoicesPending,
    isError: invoicesError,
  } = useAllInvoices({}, { enabled: canInvoices });
  const {
    data: paymentData,
    isPending: paymentsPending,
    isError: paymentsError,
  } = usePayments({ enabled: canInvoices });
  const advancesByInvoice = useInvoiceAdvances({ enabled: canInvoices });
  const { data: callData, isError: callsError } = useCalls();
  const users = useUserLookup();

  return useMemo(() => {
    const contactList = contactData ?? [];
    const quoteList = quoteData ?? [];
    const callList = callData ?? [];
    const contactById = new Map(contactList.map((contact) => [contact.id, contact]));

    const quoteValueByContact = new Map<string, number>();
    for (const quote of quoteList) {
      if (!OPEN_STATUSES.includes(quote.status) || !quote.contactId) continue;
      quoteValueByContact.set(
        quote.contactId,
        Math.max(quoteValueByContact.get(quote.contactId) ?? 0, rupeesToPaise(quote.total)),
      );
    }

    const openLeadContactIds = new Set(
      (enquiryData ?? [])
        .filter((enquiry) => enquiry.status === 'new' || enquiry.status === 'follow_up')
        .map((enquiry) => enquiry.contactId),
    );

    const resolve = createCallContactResolver(contactList);
    const calledContactIds = new Set<string>();
    for (const call of callList) {
      const match = resolve(call);
      if (match) calledContactIds.add(match.contact.id);
    }

    const failed = [
      contactsError && 'leads and contacts',
      quotesError && 'quotes',
      tasksError && 'tasks',
      canInvoices && invoicesError && 'invoices',
      canInvoices && paymentsError && 'payments',
      callsError && 'calls',
    ].filter((entry): entry is string => typeof entry === 'string');

    return {
      now,
      contacts: contactList,
      enquiries: enquiryData ?? [],
      quotes: quoteList,
      tasks: taskData ?? [],
      invoices: canInvoices
        ? withBalances(invoiceData ?? [], paymentData ?? [], advancesByInvoice)
        : [],
      payments: canInvoices ? (paymentData ?? []) : [],
      calls: callList,
      contactById,
      quoteValueByContact,
      openLeadContactIds,
      calledContactIds,
      userName: (id: string | null) => (id ? (users.get(id)?.name ?? 'Someone') : 'Nobody'),
      loading:
        contactsPending ||
        quotesPending ||
        tasksPending ||
        (canInvoices && (invoicesPending || paymentsPending)),
      failed,
      canInvoices,
      canApprove,
    };
  }, [
    now,
    contactData,
    contactsPending,
    contactsError,
    enquiryData,
    quoteData,
    quotesPending,
    quotesError,
    taskData,
    tasksPending,
    tasksError,
    invoiceData,
    invoicesPending,
    invoicesError,
    paymentData,
    paymentsPending,
    paymentsError,
    advancesByInvoice,
    callData,
    callsError,
    users,
    canInvoices,
    canApprove,
  ]);
}
