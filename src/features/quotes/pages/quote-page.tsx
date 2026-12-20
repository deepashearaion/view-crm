import {
  ArrowLeft,
  Check,
  Copy,
  FileText,
  Mail,
  MessageCircle,
  Pencil,
  Receipt,
  Send,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { PageHeader } from '@/components/data/page-header';
import { EmptyState } from '@/components/feedback/empty-state';
import { InlineAlert } from '@/components/feedback/inline-alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAccess, useUserLookup } from '@/features/auth';
import {
  enquiryStatusLabel,
  useLeadEnquiries,
  useUpdateEnquiry,
  type Contact,
  type Enquiry,
} from '@/features/contacts';
import { RecordCombobox, invoicePaths, type ComboboxItem } from '@/features/onboarding';
import { formatCurrency, formatDate, formatDateTime, toIstDate } from '@/lib/format';
import { paths } from '@/routes/paths';
import { errorMessage } from '@/services';

import { QuoteStatusBadge } from '../components/quote-status-badge';
import { EDITABLE_STATUSES, QUOTE_KIND_LABELS } from '../constants';
import {
  useCanApproveQuotes,
  useCreateQuote,
  useDecideQuote,
  useQuotes,
  useUpdateQuote,
} from '../hooks/use-quotes';
import { toQuoteLineDto } from '../api/quotes';
import {
  OverallDiscountField,
  OwnerApprovalWarning,
  QuoteLinesEditor,
  QuoteTotalsSummary,
} from '../components/quote-lines-editor';
import {
  discountProblem,
  emptyLine,
  filledLines,
  fromLine,
  lineProblem,
  toDiscount,
  toDraftDiscount,
  toLine,
  type DraftDiscount,
  type DraftLine,
} from '../draft';
import { NO_OVERALL_DISCOUNT, lineTaxable, quoteTotals } from '../totals';
import type { Quote, QuoteAction, QuoteKind, QuoteTotals } from '../types';

const contactHref = (id: string) => `${paths.contacts}?contact=${encodeURIComponent(id)}`;

/** Leads that can still be quoted, newest first. */
const OPEN_LEAD = (enquiry: Enquiry) => enquiry.status !== 'won' && enquiry.status !== 'lost';

const leadLabel = (enquiry: Enquiry) =>
  `Lead #${String(enquiry.seq)}${enquiry.need ? ` · ${enquiry.need}` : ''} (${enquiryStatusLabel(enquiry.status)})`;

export default function QuotePage() {
  const { quoteId } = useParams();
  const [searchParams] = useSearchParams();
  const { data: quotes, isPending, error, refetch } = useQuotes();
  const leads = useLeadEnquiries();
  const [editing, setEditing] = useState(false);

  if (!quoteId) {
    const kind: QuoteKind = searchParams.get('kind') === 'requested' ? 'requested' : 'given';
    if (leads.isPending) return <PageSkeleton />;
    return (
      <QuoteEditor
        key={kind}
        kind={kind}
        quote={null}
        contacts={leads.contacts ?? []}
        enquiries={leads.data ?? []}
        initialContactId={searchParams.get('contact') ?? ''}
        initialEnquiryId={searchParams.get('lead') ?? ''}
      />
    );
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-5xl p-4 sm:p-6">
        <InlineAlert>
          {errorMessage(error, 'Couldn’t load this quote.')}{' '}
          <Button variant="link" className="h-auto p-0" onClick={() => void refetch()}>
            Try again
          </Button>
        </InlineAlert>
      </div>
    );
  }
  if (isPending || leads.isPending) return <PageSkeleton />;

  const quote = quotes.find((item) => item.id === quoteId);
  if (!quote) {
    return (
      <div className="mx-auto w-full max-w-5xl p-4 sm:p-6">
        <EmptyState
          icon={FileText}
          title="Quote not found"
          description="It may have been removed, or the link is wrong."
          actions={
            <Button asChild variant="outline">
              <Link to={paths.quotations}>Back to quotes</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (editing && EDITABLE_STATUSES.includes(quote.status)) {
    return (
      <QuoteEditor
        key={quote.id}
        kind={quote.kind}
        quote={quote}
        contacts={leads.contacts ?? []}
        enquiries={leads.data ?? []}
        initialContactId={quote.contactId ?? ''}
        initialEnquiryId={quote.enquiryId ?? ''}
        onDone={() => {
          setEditing(false);
        }}
      />
    );
  }

  return (
    <QuoteView
      quote={quote}
      contact={leads.contacts?.find((contact) => contact.id === quote.contactId)}
      enquiry={leads.data?.find((enquiry) => enquiry.id === quote.enquiryId)}
      onEdit={() => {
        setEditing(true);
      }}
    />
  );
}

function PageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Editor: give a quote (draft) or request one (goes to an admin for approval)
 * ---------------------------------------------------------------------------------------------- */

const VALID_DAYS = 15;

/** The newest open lead of a contact, else their newest lead. */
function defaultLeadFor(contactId: string, enquiries: readonly Enquiry[]): string {
  const own = enquiries.filter((enquiry) => enquiry.contactId === contactId);
  const pick = own.filter(OPEN_LEAD).at(-1) ?? own.at(-1);
  return pick?.id ?? '';
}

interface QuoteEditorProps {
  kind: QuoteKind;
  quote: Quote | null;
  contacts: readonly Contact[];
  enquiries: readonly Enquiry[];
  initialContactId: string;
  initialEnquiryId: string;
  onDone?: () => void;
}

function QuoteEditor({
  kind,
  quote,
  contacts,
  enquiries,
  initialContactId,
  initialEnquiryId,
  onDone,
}: QuoteEditorProps) {
  const navigate = useNavigate();
  const access = useAccess();
  const canEdit = access.can('contacts', 'edit');
  const createQuote = useCreateQuote();
  const updateQuote = useUpdateQuote();
  const { mutate: updateEnquiry } = useUpdateEnquiry();

  const [contactId, setContactId] = useState(initialContactId);
  const [enquiryId, setEnquiryId] = useState(
    () => initialEnquiryId || (initialContactId ? defaultLeadFor(initialContactId, enquiries) : ''),
  );
  const [title, setTitle] = useState(quote?.title ?? '');
  const [lines, setLines] = useState<DraftLine[]>(() =>
    quote ? quote.lines.map(fromLine) : kind === 'given' ? [emptyLine()] : [],
  );
  const [validUntil, setValidUntil] = useState(
    () => quote?.validUntil ?? toIstDate(new Date(Date.now() + VALID_DAYS * 86_400_000)),
  );
  const [discount, setDiscount] = useState<DraftDiscount>(() =>
    toDraftDiscount(quote?.overallDiscount ?? NO_OVERALL_DISCOUNT),
  );
  const [notes, setNotes] = useState(quote?.notes ?? '');
  const [requestNote, setRequestNote] = useState(quote?.requestNote ?? '');
  const [problem, setProblem] = useState('');

  const contactItems: ComboboxItem[] = useMemo(
    () =>
      contacts.map((contact) => ({
        value: contact.id,
        label: contact.fullName || contact.mobile || contact.email || 'Unnamed contact',
        hint: contact.mobile || contact.email,
        keywords: `${contact.email} ${contact.mobile}`,
      })),
    [contacts],
  );
  const contactLeads = useMemo(
    () => enquiries.filter((enquiry) => enquiry.contactId === contactId),
    [enquiries, contactId],
  );
  const enquiry = contactLeads.find((item) => item.id === enquiryId);

  const parsed = lines.map(toLine);
  const totals = quoteTotals(parsed, toDiscount(discount));
  const saving = createQuote.isPending || updateQuote.isPending;
  const requested = kind === 'requested';

  const save = () => {
    const filled = filledLines(parsed);
    if (!contactId) {
      setProblem('Pick the customer this quote is for.');
      return;
    }
    const linesWrong = lineProblem(parsed, !requested) || discountProblem(discount);
    if (linesWrong) {
      setProblem(linesWrong);
      return;
    }
    if (requested && filled.length === 0 && !requestNote.trim()) {
      setProblem('Say what the customer needs, or add the products and services to price.');
      return;
    }
    setProblem('');

    const body = {
      contact_id: Number(contactId),
      enquiry_id: enquiry?.id ?? null,
      enquiry_seq: enquiry?.seq ?? null,
      title: title.trim() || enquiry?.need || filled[0]?.description || 'Quote',
      lines: filled.map(toQuoteLineDto),
      overall_discount_type: discount.type,
      overall_discount_value: toDiscount(discount).value,
      notes: notes.trim(),
      request_note: requestNote.trim(),
      valid_until: validUntil || null,
    };

    const onError = (mutationError: unknown) => {
      toast.error(errorMessage(mutationError, 'Couldn’t save this quote.'));
    };

    if (quote) {
      updateQuote.mutate(
        { id: quote.id, body },
        {
          onSuccess: () => {
            toast.success(`${quote.number} saved.`);
            onDone?.();
          },
          onError,
        },
      );
      return;
    }

    createQuote.mutate(
      { kind, ...body },
      {
        onSuccess: (created) => {
          toast.success(
            requested
              ? `${created.number} sent to an admin for approval.`
              : `${created.number} saved as a draft. Send it when it’s ready.`,
          );
          // The lead now has a quote: move it along unless it is already further on.
          if (enquiry && (enquiry.status === 'new' || enquiry.status === 'follow_up') && canEdit) {
            updateEnquiry({ enquiry, patch: { status: 'quoted' } });
          }
          void navigate(`${paths.quotations}/${created.id}`, { replace: true });
        },
        onError,
      },
    );
  };

  const heading = quote ? `Edit ${quote.number}` : requested ? 'Request a quote' : 'Give a quote';

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title={heading}
        description={
          requested
            ? 'Describe what the customer needs and add any lines you know. An admin checks the price and approves it before it goes out.'
            : 'Add the products and services you are quoting. It saves as a draft that you send to the customer.'
        }
        actions={
          <Button variant="ghost" asChild>
            <Link to={quote ? `${paths.quotations}/${quote.id}` : paths.quotations}>
              <ArrowLeft aria-hidden />
              Back
            </Link>
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Customer</CardTitle>
          <CardDescription>
            Each quote answers one lead. A contact who asks again gets a new lead (#2, #3…).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="quote-contact">Contact</Label>
            <RecordCombobox
              id="quote-contact"
              items={contactItems}
              value={contactId}
              onValueChange={(value) => {
                setContactId(value);
                setEnquiryId(value ? defaultLeadFor(value, enquiries) : '');
              }}
              placeholder="Pick a contact"
              searchPlaceholder="Search contacts…"
              emptyText="No contact found."
              invalid={problem !== '' && !contactId}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="quote-lead">Lead</Label>
            <Select
              value={enquiryId || 'none'}
              onValueChange={(value) => {
                setEnquiryId(value === 'none' ? '' : value);
              }}
              disabled={!contactId}
            >
              <SelectTrigger id="quote-lead" className="w-full">
                <SelectValue placeholder="Pick a lead" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not linked to a lead</SelectItem>
                {contactLeads.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {leadLabel(item)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="quote-title">Quote for</Label>
            <Input
              id="quote-title"
              value={title}
              placeholder={enquiry?.need || 'e.g. Goa holiday, 4 nights for 2 adults'}
              onChange={(event) => {
                setTitle(event.target.value);
              }}
            />
          </div>
          {requested && (
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="quote-request-note">What the customer needs (for the approver)</Label>
              <Textarea
                id="quote-request-note"
                rows={3}
                value={requestNote}
                placeholder="Dates, people, budget, anything special the admin should price in."
                onChange={(event) => {
                  setRequestNote(event.target.value);
                }}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Products and services</CardTitle>
          <CardDescription>
            Prices in rupees, before GST.{' '}
            {requested && 'Optional for a request: the approver can price it.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <QuoteLinesEditor lines={lines} onChange={setLines} />
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-[1fr_20rem]">
        <Card>
          <CardHeader>
            <CardTitle>Terms</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <OverallDiscountField id="quote-discount" value={discount} onChange={setDiscount} />
            <div className="space-y-2">
              <Label htmlFor="quote-valid">Valid until</Label>
              <Input
                id="quote-valid"
                type="date"
                className="w-48"
                value={validUntil}
                onChange={(event) => {
                  setValidUntil(event.target.value);
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="quote-notes">Notes for the customer</Label>
              <Textarea
                id="quote-notes"
                rows={3}
                value={notes}
                placeholder="Inclusions, exclusions, payment terms…"
                onChange={(event) => {
                  setNotes(event.target.value);
                }}
              />
            </div>
          </CardContent>
        </Card>
        <TotalsCard totals={totals} />
      </div>

      {problem && <InlineAlert>{problem}</InlineAlert>}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" asChild>
          <Link to={quote ? `${paths.quotations}/${quote.id}` : paths.quotations}>Cancel</Link>
        </Button>
        <Button onClick={save} disabled={saving || !canEdit}>
          {requested && !quote ? <Send aria-hidden /> : <Check aria-hidden />}
          {quote ? 'Save changes' : requested ? 'Send for approval' : 'Save draft'}
          {!quote && totals.total > 0 && ` · ${formatCurrency(totals.total)}`}
        </Button>
      </div>
    </div>
  );
}

function TotalsCard({ totals }: { totals: QuoteTotals }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Totals</CardTitle>
      </CardHeader>
      <CardContent>
        <QuoteTotalsSummary totals={totals} />
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------------------------------------
 * View: approve or reject, send, then record the customer's answer
 * ---------------------------------------------------------------------------------------------- */

const ACTION_LABELS: Record<QuoteAction, string> = {
  created: 'Created as a draft',
  requested: 'Requested, waiting for approval',
  edited: 'Edited',
  approved: 'Approved',
  rejected: 'Rejected',
  sent: 'Sent to the customer',
  accepted: 'Accepted by the customer',
  declined: 'Declined by the customer',
  invoiced: 'Invoice raised',
};

type NoteDialog = 'reject' | 'decline' | null;

function QuoteView({
  quote,
  contact,
  enquiry,
  onEdit,
}: {
  quote: Quote;
  contact: Contact | undefined;
  enquiry: Enquiry | undefined;
  onEdit: () => void;
}) {
  const access = useAccess();
  const canEdit = access.can('contacts', 'edit');
  const canApprove = useCanApproveQuotes();
  const users = useUserLookup();
  const decide = useDecideQuote();
  const { mutate: updateEnquiry } = useUpdateEnquiry();
  const [sendOpen, setSendOpen] = useState(false);
  const [noteDialog, setNoteDialog] = useState<NoteDialog>(null);

  const editable =
    EDITABLE_STATUSES.includes(quote.status) &&
    (quote.status === 'pending_approval' ? canApprove || canEdit : canEdit);

  const run = (
    decision: 'approve' | 'reject' | 'send' | 'accept' | 'decline',
    body: { note?: string; via?: string },
    done: string,
    after?: () => void,
  ) => {
    decide.mutate(
      { id: quote.id, decision, body },
      {
        onSuccess: () => {
          toast.success(done);
          after?.();
        },
        onError: (mutationError) => {
          toast.error(errorMessage(mutationError, 'Couldn’t update this quote.'));
        },
      },
    );
  };

  const nameOf = (id: string | null) => (id ? (users.get(id)?.name ?? 'Someone') : 'Someone');

  let next: ReactNode;
  if (quote.status === 'pending_approval') {
    next = canApprove ? (
      <Callout
        tone="warm"
        title="Waiting for your approval"
        text={
          quote.lines.length === 0
            ? 'Price it first: edit the quote and add the products and services, then approve.'
            : 'Check the lines and price, then approve it so it can go to the customer.'
        }
      >
        <Button
          variant="outline"
          onClick={() => {
            setNoteDialog('reject');
          }}
          disabled={decide.isPending}
        >
          <X aria-hidden />
          Reject
        </Button>
        <Button
          onClick={() => {
            run('approve', {}, `${quote.number} approved.`);
          }}
          disabled={decide.isPending || quote.lines.length === 0}
        >
          <Check aria-hidden />
          Approve
        </Button>
      </Callout>
    ) : (
      <Callout
        tone="warm"
        title="Waiting for an admin to approve"
        text="You can still change it until it is approved. It can be sent once approved."
      />
    );
  } else if (quote.status === 'draft' || quote.status === 'approved') {
    next = canEdit ? (
      <Callout
        tone="ai"
        title={quote.status === 'approved' ? 'Approved: ready to send' : 'Draft: ready to send'}
        text="Share it on WhatsApp or email, then mark it as sent so we can follow up."
      >
        <Button
          onClick={() => {
            setSendOpen(true);
          }}
          disabled={quote.lines.length === 0}
        >
          <Send aria-hidden />
          Send to customer
        </Button>
      </Callout>
    ) : null;
  } else if (quote.status === 'sent') {
    next = canEdit ? (
      <Callout
        tone="decision"
        title="Waiting for the customer"
        text={`Sent ${formatDateTime(quote.sentAt)}${quote.sentVia ? ` by ${quote.sentVia}` : ''}. Record their answer when you hear back.`}
      >
        <Button
          variant="outline"
          onClick={() => {
            setNoteDialog('decline');
          }}
          disabled={decide.isPending}
        >
          <ThumbsDown aria-hidden />
          Declined
        </Button>
        <Button
          onClick={() => {
            run('accept', {}, `${quote.number} accepted. Nice work!`, () => {
              if (enquiry && enquiry.status !== 'won') {
                updateEnquiry({ enquiry, patch: { status: 'won' } });
              }
            });
          }}
          disabled={decide.isPending}
        >
          <ThumbsUp aria-hidden />
          Accepted
        </Button>
      </Callout>
    ) : null;
  } else if (quote.status === 'accepted') {
    next = (
      <Callout
        tone="human"
        title="Accepted"
        text={
          quote.invoiceId
            ? `The customer said yes ${formatDateTime(quote.answeredAt)}. The invoice has been raised: issue it, then mark it paid when the money comes in.`
            : `The customer said yes ${formatDateTime(quote.answeredAt)}. Raise the invoice when it’s time to collect.`
        }
      >
        {quote.invoiceId ? (
          <Button asChild>
            <Link to={invoicePaths.detail(quote.invoiceId)}>
              <Receipt aria-hidden />
              Open invoice
            </Link>
          </Button>
        ) : (
          access.can('invoices', 'create') && (
            <Button asChild>
              <Link to={invoicePaths.createForQuote(quote.id)}>
                <Receipt aria-hidden />
                Create invoice
              </Link>
            </Button>
          )
        )}
      </Callout>
    );
  } else {
    next = (
      <Callout
        tone="destructive"
        title={quote.status === 'rejected' ? 'Rejected by an admin' : 'Declined by the customer'}
        text={
          (quote.status === 'rejected' ? quote.decisionNote : quote.answerNote) ||
          'No reason given.'
        }
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title={`${quote.number} · ${quote.title}`}
        badges={
          <>
            <QuoteStatusBadge status={quote.status} />
            <Badge variant="outline">{QUOTE_KIND_LABELS[quote.kind]}</Badge>
          </>
        }
        description={
          <>
            {contact ? (
              <Link to={contactHref(contact.id)} className="underline-offset-4 hover:underline">
                {contact.fullName || 'Unnamed contact'}
              </Link>
            ) : (
              'No contact'
            )}
            {quote.enquirySeq !== null && ` · Lead #${String(quote.enquirySeq)}`}
            {quote.validUntil && ` · Valid until ${formatDate(quote.validUntil)}`}
          </>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" asChild>
              <Link to={paths.quotations}>
                <ArrowLeft aria-hidden />
                All quotes
              </Link>
            </Button>
            {editable && (
              <Button variant="outline" onClick={onEdit}>
                <Pencil aria-hidden />
                Edit
              </Button>
            )}
          </div>
        }
      />

      {next}

      {EDITABLE_STATUSES.includes(quote.status) || quote.status === 'approved' ? (
        <OwnerApprovalWarning totals={quoteTotals(quote.lines, quote.overallDiscount)} />
      ) : null}

      {quote.requestNote && (
        <Card size="sm">
          <CardHeader>
            <CardTitle>What the customer needs</CardTitle>
            <CardDescription>
              Written by {nameOf(quote.createdBy)} for the approver.
            </CardDescription>
          </CardHeader>
          <CardContent className="whitespace-pre-wrap">{quote.requestNote}</CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Products and services</CardTitle>
        </CardHeader>
        <CardContent>
          {quote.lines.length === 0 ? (
            <p className="text-sm text-muted-foreground">Not priced yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Product or service</th>
                    <th className="px-3 py-2 text-right font-medium">Qty</th>
                    <th className="px-3 py-2 text-right font-medium">Price</th>
                    <th className="px-3 py-2 text-right font-medium">Disc</th>
                    <th className="px-3 py-2 text-right font-medium">GST</th>
                    <th className="py-2 pl-3 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {quote.lines.map((line, index) => (
                    <tr key={`${String(index)}-${line.description}`}>
                      <td className="py-2 pr-3">{line.description}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{line.quantity}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatCurrency(line.unitPrice)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {line.discountPercent ? `${String(line.discountPercent)}%` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{line.taxPercent}%</td>
                      <td className="py-2 pl-3 text-right font-medium tabular-nums">
                        {formatCurrency(lineTaxable(line))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-[1fr_20rem]">
        <Card>
          <CardHeader>
            <CardTitle>History</CardTitle>
            {quote.notes && (
              <CardDescription className="whitespace-pre-wrap">
                Notes for the customer: {quote.notes}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <ol className="space-y-3 border-l pl-4">
              {[...quote.history].reverse().map((event, index) => (
                <li key={`${event.at}-${String(index)}`} className="text-sm">
                  <p className="font-medium">{ACTION_LABELS[event.action]}</p>
                  <p className="text-xs text-muted-foreground">
                    {nameOf(event.by)} · {formatDateTime(event.at)}
                  </p>
                  {event.note && <p className="mt-0.5 whitespace-pre-wrap">{event.note}</p>}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
        <TotalsCard totals={quoteTotals(quote.lines, quote.overallDiscount)} />
      </div>

      <SendDialog
        open={sendOpen}
        onOpenChange={setSendOpen}
        quote={quote}
        contact={contact}
        pending={decide.isPending}
        onSent={(via) => {
          run('send', { via }, `${quote.number} marked as sent.`, () => {
            setSendOpen(false);
          });
        }}
      />

      <NoteDialogView
        open={noteDialog !== null}
        onOpenChange={(open) => {
          if (!open) setNoteDialog(null);
        }}
        title={noteDialog === 'reject' ? `Reject ${quote.number}?` : 'The customer declined'}
        description={
          noteDialog === 'reject'
            ? 'Tell the person who asked why, so they can fix it or tell the customer.'
            : 'Why did they say no? It helps us quote better next time.'
        }
        required={noteDialog === 'reject'}
        confirmLabel={noteDialog === 'reject' ? 'Reject' : 'Mark as declined'}
        pending={decide.isPending}
        onConfirm={(note) => {
          const decision = noteDialog === 'reject' ? 'reject' : 'decline';
          run(
            decision,
            { note },
            decision === 'reject'
              ? `${quote.number} rejected.`
              : `${quote.number} marked as declined.`,
            () => {
              setNoteDialog(null);
            },
          );
        }}
      />
    </div>
  );
}

const TONES = {
  ai: 'border-ai/25 bg-ai-muted',
  warm: 'border-lead-warm/30 bg-lead-warm-muted',
  decision: 'border-decision/25 bg-decision-muted',
  human: 'border-human/25 bg-human-muted',
  destructive: 'border-destructive/30 bg-destructive/10',
} as const;

function Callout({
  tone,
  title,
  text,
  children,
}: {
  tone: keyof typeof TONES;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${TONES[tone]}`}
    >
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

function quoteMessage(quote: Quote, contact: Contact | undefined): string {
  const totals = quoteTotals(quote.lines, quote.overallDiscount);
  const lines = quote.lines.map(
    (line) =>
      `• ${line.description} × ${String(line.quantity)}: ${formatCurrency(lineTaxable(line))}`,
  );
  return [
    `Hi${contact?.fullName ? ` ${contact.fullName.split(' ')[0]}` : ''}, here is your quote ${quote.number} for ${quote.title}:`,
    '',
    ...lines,
    '',
    `Total with GST: ${formatCurrency(totals.total)}`,
    quote.validUntil ? `Valid until ${formatDate(quote.validUntil)}.` : '',
    quote.notes,
  ]
    .filter((line, index, all) => line !== '' || all[index - 1] !== '')
    .join('\n')
    .trim();
}

function SendDialog({
  open,
  onOpenChange,
  quote,
  contact,
  pending,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quote: Quote;
  contact: Contact | undefined;
  pending: boolean;
  onSent: (via: string) => void;
}) {
  const message = quoteMessage(quote, contact);
  const phone = (contact?.mobile ?? '').replace(/\D/g, '');
  const whatsapp = phone
    ? `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(message)}`
    : '';
  const email = contact?.email
    ? `mailto:${contact.email}?subject=${encodeURIComponent(`Quote ${quote.number}: ${quote.title}`)}&body=${encodeURIComponent(message)}`
    : '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Send {quote.number}</DialogTitle>
          <DialogDescription>
            Open WhatsApp or email with the quote written out, then mark it as sent.
          </DialogDescription>
        </DialogHeader>
        <Textarea readOnly rows={9} value={message} className="font-mono text-xs" />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild disabled={!whatsapp}>
            {whatsapp ? (
              <a href={whatsapp} target="_blank" rel="noreferrer">
                <MessageCircle aria-hidden />
                WhatsApp
              </a>
            ) : (
              <span>
                <MessageCircle aria-hidden />
                No mobile number
              </span>
            )}
          </Button>
          <Button variant="outline" size="sm" asChild disabled={!email}>
            {email ? (
              <a href={email}>
                <Mail aria-hidden />
                Email
              </a>
            ) : (
              <span>
                <Mail aria-hidden />
                No email
              </span>
            )}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void navigator.clipboard.writeText(message).then(
                () => toast.success('Quote copied.'),
                () => toast.error('Couldn’t copy. Select the text and copy it yourself.'),
              );
            }}
          >
            <Copy aria-hidden />
            Copy
          </Button>
        </div>
        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <span className="self-center text-sm text-muted-foreground">Mark as sent by:</span>
          <div className="flex flex-wrap gap-2">
            {(['WhatsApp', 'email', 'other'] as const).map((via) => (
              <Button
                key={via}
                variant={via === 'WhatsApp' ? 'default' : 'outline'}
                disabled={pending}
                onClick={() => {
                  onSent(via);
                }}
              >
                {via === 'WhatsApp' ? 'WhatsApp' : via === 'email' ? 'Email' : 'Other'}
              </Button>
            ))}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NoteDialogView({
  open,
  onOpenChange,
  title,
  description,
  required,
  confirmLabel,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  required: boolean;
  confirmLabel: string;
  pending: boolean;
  onConfirm: (note: string) => void;
}) {
  const [note, setNote] = useState('');
  const missing = required && !note.trim();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setNote('');
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="quote-decision-note">Reason{required ? '' : ' (optional)'}</Label>
          <Textarea
            id="quote-decision-note"
            rows={3}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending || missing}
            onClick={() => {
              onConfirm(note.trim());
              setNote('');
            }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
