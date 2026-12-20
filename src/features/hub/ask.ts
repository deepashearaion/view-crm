import { paymentMethodLabel } from '@/features/onboarding';
import type { Product } from '@/features/products';
import { NO_ANSWER_DAYS, OPEN_STATUSES, type Quote } from '@/features/quotes';
import { taskStatus } from '@/features/tasks';
import { formatPaise, plural } from '@/lib/format';

import { DAY, HOUR, formatSpan, isLate, isOwed, type CrmSnapshot } from './snapshot';

/** Who is asking. Each door only sees facts at its level or below. */
export type Door = 'customer' | 'sales' | 'owner';

/** 1 = customer, 2 = staff, 3 = manager or owner. */
export type Level = 1 | 2 | 3;

export const LEVEL_LABEL: Record<Level, string> = { 1: 'Customer', 2: 'Staff', 3: 'Manager' };

export const DOOR_LEVEL: Record<Door, Level> = { customer: 1, sales: 2, owner: 3 };

export interface AskContext {
  snapshot: CrmSnapshot;
  products: Product[];
  /** The signed-in user, for "my" questions on the sales door. */
  meId: string | null;
}

export interface Answer {
  /** found: answered from data. blocked: the fact is above this door. person: a person answers. */
  kind: 'found' | 'blocked' | 'person' | 'unknown';
  text: string;
  /** Which look-ups were used, shown under the answer. */
  used: string[];
}

interface Tool {
  name: string;
  level: Level;
  match: RegExp;
  run: (question: string, context: AskContext, door: Door) => string;
}

/** Customers never get an automatic answer on these: a person always replies. */
const PERSON_ONLY =
  /discount|less price|reduce|cheaper|negotiat|best price|refund|money back|complain|not happy|damaged|wrong item|cheated|bad service|medicine|dose|legal advice|can i sue/;

function findProduct(question: string, products: Product[]): Product | undefined {
  const text = question.toLowerCase();
  let best: Product | undefined;
  let bestScore = 0;
  for (const product of products) {
    const words = product.name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 3);
    const score = words.filter((word) => text.includes(word)).length;
    if (score > bestScore) {
      best = product;
      bestScore = score;
    }
  }
  return best;
}

const rupees = (value: number) => formatPaise(Math.round(value * 100));

/** Records the asker may see: on the sales door, only their own. */
function scope(context: AskContext, door: Door) {
  const { snapshot, meId } = context;
  const mine = door === 'sales';
  return {
    contacts: mine ? snapshot.contacts.filter((c) => c.leadOwnerId === meId) : snapshot.contacts,
    enquiries: mine ? snapshot.enquiries.filter((e) => e.ownerId === meId) : snapshot.enquiries,
    quotes: mine ? snapshot.quotes.filter((q) => q.createdBy === meId) : snapshot.quotes,
    tasks: mine ? snapshot.tasks.filter((t) => t.assigneeId === meId) : snapshot.tasks,
    invoices: mine ? snapshot.invoices.filter((i) => i.ownerId === meId) : snapshot.invoices,
  };
}

const sum = (quotes: Quote[]) => rupees(quotes.reduce((total, q) => total + q.total, 0));

/** Accepted in the last 30 days. */
const recentlyAccepted = (quotes: Quote[], now: number) =>
  quotes.filter(
    (q) =>
      q.status === 'accepted' && q.answeredAt && now - new Date(q.answeredAt).getTime() < 30 * DAY,
  );

const list = (names: string[], limit = 5) =>
  names.length > limit
    ? `${names.slice(0, limit).join(', ')} and ${String(names.length - limit)} more`
    : names.join(', ');

const TOOLS: Tool[] = [
  {
    name: 'Leads',
    level: 2,
    match:
      /no (call|reply)|not (been )?(called|replied)|nobody (called|answered)|waiting for (a |their )?(first )?(call|reply)|unanswered|never answered/,
    run: (_q, context, door) => {
      const { now, contactById, calledContactIds } = context.snapshot;
      const waiting = scope(context, door).enquiries.filter(
        (e) =>
          e.status === 'new' &&
          contactById.get(e.contactId)?.temperature === 'hot' &&
          !calledContactIds.has(e.contactId),
      );
      if (waiting.length === 0) return 'Every hot lead has had a call.';
      return `${plural(waiting.length, 'hot lead')} with no call yet: ${list(
        waiting.map(
          (e) =>
            `${contactById.get(e.contactId)?.fullName ?? 'Someone'} #${String(e.seq)} (${formatSpan(now - new Date(e.createdAt).getTime())})`,
        ),
      )}.`;
    },
  },
  {
    name: 'Tasks',
    level: 2,
    match:
      /follow.?up|who (should|do) i (call|ring)|call today|who to call|due today|late task|overdue/,
    run: (_q, context, door) => {
      const { now, contactById } = context.snapshot;
      const due = scope(context, door)
        .tasks.filter((t) => {
          const status = taskStatus(t, now);
          return (
            status === 'overdue' ||
            (status === 'upcoming' && t.dueAt && new Date(t.dueAt).getTime() < now + 6 * HOUR)
          );
        })
        .sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
      if (due.length === 0) return 'No follow-ups are late or due in the next few hours.';
      return `Follow-ups late or due soon: ${list(
        due.map((t) => {
          const who = t.contactId ? contactById.get(t.contactId)?.fullName : undefined;
          const late = taskStatus(t, now) === 'overdue';
          const when = t.dueAt ? new Date(t.dueAt).getTime() : now;
          return `${t.title}${who ? ` with ${who}` : ''} (${late ? `late by ${formatSpan(now - when)}` : `due in ${formatSpan(when - now)}`})`;
        }),
      )}.`;
    },
  },
  {
    name: 'Leads',
    level: 2,
    match: /how many (new |open |hot )?leads|number of leads|leads (do i|have i|did)/,
    run: (_q, context, door) => {
      const { now, contactById } = context.snapshot;
      const leads = scope(context, door).enquiries.filter(
        (e) => e.status !== 'won' && e.status !== 'lost',
      );
      const week = leads.filter((e) => now - new Date(e.createdAt).getTime() < 7 * DAY).length;
      const hot = leads.filter((e) => contactById.get(e.contactId)?.temperature === 'hot').length;
      const repeat = leads.filter((e) => e.seq > 1).length;
      return `${plural(leads.length, 'open lead')}: ${String(hot)} hot, ${String(week)} came in the last 7 days, ${String(repeat)} from people asking again.`;
    },
  },
  {
    name: 'Collected',
    level: 2,
    match: /collected|received|got paid|came in|payments? (in|received|this)/,
    run: (_q, context, door) => {
      const { now, payments } = context.snapshot;
      const invoiceIds = new Set(scope(context, door).invoices.map((i) => i.id));
      const recent = payments.filter(
        (p) =>
          invoiceIds.has(p.invoiceId) &&
          now - new Date(`${p.paidOn}T00:00:00+05:30`).getTime() < 30 * DAY,
      );
      if (recent.length === 0) return 'No payments have been recorded in the last 30 days.';
      const total = recent.reduce((sum, p) => sum + p.amountPaise, 0);
      const byMethod = new Map<string, number>();
      for (const p of recent)
        byMethod.set(
          paymentMethodLabel(p.method),
          (byMethod.get(paymentMethodLabel(p.method)) ?? 0) + p.amountPaise,
        );
      return `${formatPaise(total)} collected in the last 30 days from ${plural(recent.length, 'payment')}: ${list(
        [...byMethod].map(([method, paise]) => `${method} ${formatPaise(paise)}`),
      )}.`;
    },
  },
  {
    name: 'Invoices',
    level: 2,
    match: /collect|outstanding|unpaid|pending payment|owe(s)? us|not paid|hasn.t paid|due money/,
    run: (_q, context, door) => {
      const owed = scope(context, door).invoices.filter(isOwed);
      if (owed.length === 0) return 'No issued invoices are waiting to be collected.';
      const late = owed.filter((i) => isLate(i, context.snapshot.now));
      const total = owed.reduce((sum, i) => sum + i.balancePaise, 0);
      return `${formatPaise(total)} to collect on ${plural(owed.length, 'invoice')}${
        late.length ? `, ${String(late.length)} already late` : ''
      }: ${list(owed.map((i) => `${i.billToName || 'a customer'} ${formatPaise(i.balancePaise)}`))}.`;
    },
  },
  {
    name: 'Price list',
    level: 1,
    match: /price|cost of|rate of|how much (is|does|for)/,
    run: (question, context) => {
      const product = findProduct(question, context.products);
      if (product)
        return `${product.name} is ${rupees(product.sellingPrice)}${product.unit ? ` per ${product.unit}` : ''}, before tax.`;
      if (context.products.length === 0) return '';
      return `Some of what we offer: ${list(
        context.products.slice(0, 4).map((p) => `${p.name} at ${rupees(p.sellingPrice)}`),
        4,
      )}. Which one are you looking at?`;
    },
  },
  {
    name: 'Stock',
    level: 1,
    match: /in stock|available|availability|in hand|left/,
    run: (question, context, door) => {
      const product = findProduct(question, context.products);
      if (product?.stock === undefined || product.stock === null) return '';
      if (door === 'customer')
        return product.stock > 0
          ? `Yes, ${product.name} is available.`
          : `${product.name} is sold out right now.`;
      return `${product.name}: ${String(product.stock)} in stock.`;
    },
  },
  {
    name: 'Quotes',
    level: 2,
    match: /my (sales|quotes|deals)|how much (have|did) i (sell|win)|did i win/,
    run: (_q, context, door) => {
      const { now } = context.snapshot;
      const quotes = scope(context, door).quotes;
      const won = recentlyAccepted(quotes, now);
      const open = quotes.filter((q) => OPEN_STATUSES.includes(q.status));
      return `Last 30 days: ${plural(won.length, 'quote')} accepted worth ${sum(won)}. ${plural(open.length, 'open quote')} worth ${sum(open)}.`;
    },
  },
  {
    name: 'Quotes',
    level: 2,
    match: /stuck|waiting too long|slow quotes|which quotes|no answer|approv/,
    run: (_q, context, door) => {
      const { now, contactById } = context.snapshot;
      const quotes = scope(context, door).quotes;
      const who = (q: Quote) =>
        `${q.number}${q.contactId ? ` for ${contactById.get(q.contactId)?.fullName ?? 'someone'}` : ''}`;
      const approval = quotes.filter((q) => q.status === 'pending_approval');
      const unsent = quotes.filter((q) => q.status === 'draft' || q.status === 'approved');
      const silent = quotes.filter(
        (q) =>
          q.status === 'sent' &&
          q.sentAt &&
          now - new Date(q.sentAt).getTime() > NO_ANSWER_DAYS * DAY,
      );
      if (approval.length + unsent.length + silent.length === 0)
        return 'No quote is waiting: nothing for approval, nothing unsent, and every sent quote got an answer.';
      const parts = [
        approval.length && `waiting for approval: ${list(approval.map(who))}`,
        unsent.length && `not sent yet: ${list(unsent.map(who))}`,
        silent.length &&
          `no answer for ${String(NO_ANSWER_DAYS)}+ days: ${list(silent.map((q) => `${who(q)} (${rupees(q.total)})`))}`,
      ].filter(Boolean);
      return `Quotes that need a push. ${parts.join('. ')}.`;
    },
  },
  {
    name: 'Sources',
    level: 3,
    match: /source|channel|where.*(leads|buyers|customers).*(from|come)|best buyers/,
    run: (_q, context) => {
      const rows = new Map<string, { leads: number; customers: number }>();
      for (const c of context.snapshot.contacts) {
        const key = c.source || 'Unknown';
        const row = rows.get(key) ?? { leads: 0, customers: 0 };
        row.leads++;
        if (c.lifecycleStage === 'customer') row.customers++;
        rows.set(key, row);
      }
      const sorted = [...rows.entries()].sort(
        (a, b) => b[1].customers - a[1].customers || b[1].leads - a[1].leads,
      );
      const best = sorted[0];
      if (!best) return '';
      const others = sorted
        .slice(1)
        .map(([name, row]) => `${name} ${String(row.customers)} of ${String(row.leads)}`);
      const rest = others.length > 0 ? ` Others: ${list(others, 4)}.` : '';
      return `Most customers came from ${best[0]}: ${String(best[1].customers)} of ${String(best[1].leads)} leads.${rest}`;
    },
  },
  {
    name: 'Team',
    level: 3,
    match: /who.*(best|top|doing well|weak|slow)|best (sales|person)|team|each (staff|person)/,
    run: (_q, context) => {
      const { now, quotes, userName } = context.snapshot;
      const byOwner = new Map<string, number>();
      for (const q of recentlyAccepted(quotes, now)) {
        const key = q.createdBy ?? '';
        byOwner.set(key, (byOwner.get(key) ?? 0) + q.total);
      }
      if (byOwner.size === 0) return 'No quote has been accepted in the last 30 days.';
      return `Quotes accepted in the last 30 days: ${list(
        [...byOwner.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([id, value]) => `${userName(id || null)} ${rupees(value)}`),
      )}.`;
    },
  },
  {
    name: 'Lost quotes',
    level: 3,
    match: /why.*(lose|lost|losing)|lost (leads|sales|quotes|deals)|reasons? .*lost/,
    run: (_q, context) => {
      const reasons = new Map<string, number>();
      const add = (why: string) => {
        const key = why.trim() || 'No reason noted';
        reasons.set(key, (reasons.get(key) ?? 0) + 1);
      };
      for (const q of context.snapshot.quotes) if (q.status === 'declined') add(q.answerNote);
      for (const e of context.snapshot.enquiries) if (e.status === 'lost') add(e.lostReason);
      if (reasons.size === 0) return 'No quotes or leads have been lost yet.';
      return `Declined quotes and lost leads, by reason: ${list(
        [...reasons.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([why, count]) => `${why} (${String(count)})`),
      )}.`;
    },
  },
  {
    name: 'GST',
    level: 3,
    match: /\bgst\b|tax/,
    run: (_q, context) => {
      const issued = context.snapshot.invoices.filter((i) => i.status === 'issued');
      const gst = issued.reduce((s, i) => s + i.cgstPaise + i.sgstPaise + i.igstPaise, 0);
      return `GST charged on ${plural(issued.length, 'issued invoice')}: ${formatPaise(gst)}. See Money, GST for each month and the accountant file.`;
    },
  },
  {
    name: 'Quotes',
    level: 3,
    match: /sales|revenue|turnover|income|how much.*(sold|sell|won)/,
    run: (_q, context) => {
      const { now, quotes } = context.snapshot;
      const won = recentlyAccepted(quotes, now);
      return `Accepted in the last 30 days: ${sum(won)} from ${plural(won.length, 'quote')}.`;
    },
  },
];

/** Answers only from look-ups. Nothing is guessed: no matching fact means a person is asked. */
export function answer(door: Door, question: string, context: AskContext): Answer {
  const text = question.toLowerCase().trim();
  if (door === 'customer' && PERSON_ONLY.test(text)) {
    return {
      kind: 'person',
      text: 'A person always answers this. The assistant never replies to discounts, refunds, complaints or advice.',
      used: [],
    };
  }
  const level = DOOR_LEVEL[door];
  const tool = TOOLS.find((entry) => entry.match.test(text));
  if (!tool) return { kind: 'unknown', text: '', used: [] };
  if (tool.level > level) {
    return {
      kind: 'blocked',
      text: `That is marked ${LEVEL_LABEL[tool.level]}, and this door only sees ${LEVEL_LABEL[level]} information and below.`,
      used: [],
    };
  }
  const result = tool.run(text, context, door);
  return result
    ? { kind: 'found', text: result, used: [tool.name] }
    : { kind: 'unknown', text: '', used: [] };
}

export const SUGGESTIONS: Record<Door, string[]> = {
  customer: ['What is the price?', 'Is it available?', 'Can you give a discount?'],
  sales: [
    'Which hot leads have no call yet?',
    'Who should I call today?',
    'How much do I have to collect?',
    'How did my sales go?',
  ],
  owner: [
    'Which source gives the best buyers?',
    'Who is doing best?',
    'Why do we lose quotes?',
    'Which quotes are waiting?',
    'How much is waiting to be collected?',
  ],
};

/** What each door may see, from the design's field levels. */
export const FIELDS: [string, Level][] = [
  ['Price list', 1],
  ['Whether something is available (yes or no)', 1],
  ['Exact stock', 2],
  ['Their own leads, calls and follow-ups', 2],
  ['Money they have to collect', 2],
  ['Their own quotes and sales', 2],
  ['All leads and the whole team’s numbers', 3],
  ['Sales and which source gives buyers', 3],
  ['Why quotes are lost', 3],
  ['GST on invoices', 3],
];
