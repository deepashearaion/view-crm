import { NO_ANSWER_DAYS } from '@/features/quotes';
import { taskStatus } from '@/features/tasks';
import { formatPaise, rupeesToPaise } from '@/lib/format';
import { paths } from '@/routes/paths';

import { DAY, formatSpan, isLate, type CrmSnapshot } from './snapshot';

export type TodayKind =
  | 'hot_lead'
  | 'late_task'
  | 'due_task'
  | 'collect'
  | 'draft'
  | 'approve_quote'
  | 'send_quote'
  | 'chase_quote';

export interface TodayAction {
  label: string;
  /** In-app route, or a tel: link. */
  to: string;
  primary?: boolean;
}

export interface TodayItem {
  id: string;
  kind: TodayKind;
  text: string;
  why: string;
  /** Money that waits on this, in paise; 0 when unknown. */
  moneyPaise: number;
  score: number;
  actions: TodayAction[];
}

const contactHref = (id: string) => `${paths.contacts}?contact=${encodeURIComponent(id)}`;
const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

/**
 * Today's work, as in the design: a short list of what needs doing, ordered by the money at risk.
 * Things with no known value still rank by urgency (a floor score per kind).
 */
export function buildTodayItems(snapshot: CrmSnapshot): TodayItem[] {
  const { now, contactById, quoteValueByContact } = snapshot;
  const items: TodayItem[] = [];
  const worth = (contactId: string | null) =>
    contactId ? (quoteValueByContact.get(contactId) ?? 0) : 0;
  const rank = (money: number, weight: number, floor: number) => money * weight + floor;

  // Hot new leads nobody has called yet: one item per contact, for their newest lead.
  const newest = new Map<string, CrmSnapshot['enquiries'][number]>();
  for (const enquiry of snapshot.enquiries) {
    if (enquiry.status !== 'new') continue;
    const seen = newest.get(enquiry.contactId);
    if (!seen || enquiry.seq > seen.seq) newest.set(enquiry.contactId, enquiry);
  }
  for (const enquiry of newest.values()) {
    const contact = contactById.get(enquiry.contactId);
    if (contact?.temperature !== 'hot') continue;
    if (snapshot.calledContactIds.has(contact.id)) continue;
    const money = worth(contact.id);
    const waited = now - new Date(enquiry.createdAt).getTime();
    const need = enquiry.need || contact.destination;
    items.push({
      id: `hot-${enquiry.id}`,
      kind: 'hot_lead',
      text: `${contact.fullName} (Lead #${String(enquiry.seq)}) is hot with no call yet`,
      why: `Came in ${formatSpan(waited)} ago${enquiry.source ? ` from ${enquiry.source}` : ''}${
        need ? `, about ${need}` : ''
      }. Score ${String(contact.score ?? '–')}.`,
      moneyPaise: money,
      score: rank(money, 1.3, 9_000_000 + Math.min(waited / DAY, 30) * 10_000),
      actions: [
        ...(contact.mobile ? [{ label: 'Call', to: telHref(contact.mobile), primary: true }] : []),
        { label: 'Open', to: contactHref(contact.id), primary: !contact.mobile },
      ],
    });
  }

  // Follow-ups: late ones first, then ones due today.
  for (const task of snapshot.tasks) {
    const status = taskStatus(task, now);
    if (status !== 'overdue' && status !== 'upcoming') continue;
    const due = task.dueAt ? new Date(task.dueAt).getTime() : 0;
    if (status === 'upcoming' && due > now + DAY) continue;
    const contact = task.contactId ? contactById.get(task.contactId) : undefined;
    const money = worth(task.contactId);
    const late = status === 'overdue';
    items.push({
      id: `task-${task.id}`,
      kind: late ? 'late_task' : 'due_task',
      text: contact ? `${task.title}: ${contact.fullName}` : task.title,
      why: `${late ? `Late by ${formatSpan(now - due)}` : `Due in ${formatSpan(due - now)}`}. With ${snapshot.userName(task.assigneeId)}.`,
      moneyPaise: money,
      score: rank(money, late ? 1.1 : 0.8, late ? 6_000_000 : 3_000_000),
      actions: [
        ...(contact?.mobile && task.type === 'call'
          ? [{ label: 'Call', to: telHref(contact.mobile), primary: true }]
          : []),
        { label: 'Open', to: `${paths.tasks}?task=${encodeURIComponent(task.id)}` },
      ],
    });
  }

  // Money to collect that is already late.
  for (const invoice of snapshot.invoices) {
    if (!isLate(invoice, now)) continue;
    const due = new Date(`${invoice.dueDate ?? ''}T23:59:59+05:30`).getTime();
    items.push({
      id: `collect-${invoice.id}`,
      kind: 'collect',
      text: `${formatPaise(invoice.balancePaise)} to collect from ${invoice.billToName || 'a customer'}`,
      why: `Invoice ${invoice.number ?? ''} is ${formatSpan(now - due)} past the due date.`,
      moneyPaise: invoice.balancePaise,
      score: rank(invoice.balancePaise, 1.1, 5_000_000),
      actions: [
        ...(invoice.billToPhone
          ? [{ label: 'Call', to: telHref(invoice.billToPhone), primary: true }]
          : []),
        { label: 'Open', to: `${paths.invoices}/${invoice.id}` },
      ],
    });
  }

  // Drafts that were never issued.
  for (const invoice of snapshot.invoices) {
    if (invoice.status !== 'draft') continue;
    const age = now - new Date(invoice.createdAt).getTime();
    if (age < DAY) continue;
    items.push({
      id: `draft-${invoice.id}`,
      kind: 'draft',
      text: `Draft invoice for ${invoice.billToName || 'a customer'} is not issued`,
      why: `Started ${formatSpan(age)} ago. Nothing can be collected until it is issued.`,
      moneyPaise: invoice.totalPaise,
      score: rank(invoice.totalPaise, 0.9, 2_000_000),
      actions: [{ label: 'Finish it', to: `${paths.invoices}/${invoice.id}`, primary: true }],
    });
  }

  // Quotes: approvals waiting on an admin, quotes ready to send, and sent ones with no answer.
  for (const quote of snapshot.quotes) {
    const contact = quote.contactId ? contactById.get(quote.contactId) : undefined;
    const who = contact ? ` for ${contact.fullName}` : '';
    const money = rupeesToPaise(quote.total);
    const open = { label: 'Open', to: `${paths.quotations}/${quote.id}`, primary: true };
    if (quote.status === 'pending_approval' && snapshot.canApprove) {
      const waited = now - new Date(quote.createdAt).getTime();
      items.push({
        id: `approve-${quote.id}`,
        kind: 'approve_quote',
        text: `Approve quote ${quote.number}${who}`,
        why: `Requested by ${snapshot.userName(quote.createdBy)} ${formatSpan(waited)} ago. It can’t go out until it is approved.`,
        moneyPaise: money,
        score: rank(money, 1, 4_000_000 + Math.min(waited / DAY, 30) * 10_000),
        actions: [{ ...open, label: 'Review' }],
      });
    } else if (quote.status === 'draft' || quote.status === 'approved') {
      const since = new Date(quote.decidedAt ?? quote.createdAt).getTime();
      if (now - since < 2 * 3_600_000) continue;
      items.push({
        id: `send-${quote.id}`,
        kind: 'send_quote',
        text: `Send quote ${quote.number}${who}`,
        why: `${quote.status === 'approved' ? 'Approved' : 'Drafted'} ${formatSpan(now - since)} ago and not sent yet.`,
        moneyPaise: money,
        score: rank(money, 1, 3_500_000),
        actions: [{ ...open, label: 'Send' }],
      });
    } else if (quote.status === 'sent' && quote.sentAt) {
      const waited = now - new Date(quote.sentAt).getTime();
      if (waited < NO_ANSWER_DAYS * DAY) continue;
      items.push({
        id: `chase-${quote.id}`,
        kind: 'chase_quote',
        text: `No answer on quote ${quote.number}${who}`,
        why: `Sent ${formatSpan(waited)} ago. A quick call often gets a yes or a no.`,
        moneyPaise: money,
        score: rank(money, 0.8, 1_500_000),
        actions: [
          ...(contact?.mobile
            ? [{ label: 'Call', to: telHref(contact.mobile), primary: true }]
            : []),
          { ...open, primary: !contact?.mobile },
        ],
      });
    }
  }

  return items.sort((a, b) => b.score - a.score);
}
