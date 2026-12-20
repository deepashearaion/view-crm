import { Check, ExternalLink, FilePlus2, FileQuestion, HandCoins } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { InlineAlert } from '@/components/feedback/inline-alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUpdateEnquiry } from '@/features/contacts';
import {
  EDITABLE_STATUSES,
  OverallDiscountField,
  QuoteLinesEditor,
  QuoteStatusBadge,
  QuoteTotalsSummary,
  discountProblem,
  emptyLine,
  filledLines,
  fromLine,
  lineProblem,
  newQuoteHref,
  quoteTotals,
  toDiscount,
  toDraftDiscount,
  toLine,
  toQuoteLineDto,
  useCreateQuote,
  useUpdateQuote,
  type Advance,
  type DraftDiscount,
  type DraftLine,
  type Quote,
} from '@/features/quotes';
import { formatCurrency, formatDate, formatPaise, toIstDate } from '@/lib/format';
import { paths } from '@/routes/paths';
import { errorMessage } from '@/services';

import { AdvanceDialog } from './advance-dialog';
import type { LeadRow } from './lead-columns';

const VALID_DAYS = 15;

/** Edits one quote's items and overall discount, or drafts a new quote when `quote` is null. */
function QuoteForm({
  lead,
  quote,
  canEdit,
  onSaved,
  onCancel,
}: {
  lead: LeadRow;
  quote: Quote | null;
  canEdit: boolean;
  onSaved: (quote: Quote) => void;
  onCancel?: () => void;
}) {
  const createQuote = useCreateQuote();
  const updateQuote = useUpdateQuote();
  const { mutate: updateEnquiry } = useUpdateEnquiry();
  const editable = canEdit && (!quote || EDITABLE_STATUSES.includes(quote.status));
  const [title, setTitle] = useState(quote?.title ?? '');
  const [lines, setLines] = useState<DraftLine[]>(() =>
    quote ? quote.lines.map(fromLine) : [emptyLine()],
  );
  const [discount, setDiscount] = useState<DraftDiscount>(() =>
    toDraftDiscount(quote?.overallDiscount ?? { type: 'amount', value: 0 }),
  );
  const [problem, setProblem] = useState('');
  const parsed = lines.map(toLine);
  const totals = quoteTotals(parsed, toDiscount(discount));
  const saving = createQuote.isPending || updateQuote.isPending;
  const idPrefix = `lead-quote-${quote?.id ?? 'new'}`;

  const save = () => {
    const wrong = lineProblem(parsed, true) || discountProblem(discount);
    if (wrong) {
      setProblem(wrong);
      return;
    }
    setProblem('');
    const filled = filledLines(parsed);
    const body = {
      title: title.trim() || lead.need || filled[0]?.description || 'Quote',
      lines: filled.map(toQuoteLineDto),
      overall_discount_type: discount.type,
      overall_discount_value: toDiscount(discount).value,
    };
    const onError = (error: unknown) => {
      setProblem(errorMessage(error, 'Couldn’t save this quote.'));
    };
    if (quote) {
      updateQuote.mutate(
        { id: quote.id, body },
        {
          onSuccess: (saved) => {
            toast.success(`${saved.number} saved.`);
            onSaved(saved);
          },
          onError,
        },
      );
      return;
    }
    createQuote.mutate(
      {
        kind: 'given',
        contact_id: Number(lead.contactId),
        enquiry_id: lead.id,
        enquiry_seq: lead.seq,
        notes: '',
        request_note: '',
        valid_until: toIstDate(new Date(Date.now() + VALID_DAYS * 86_400_000)),
        ...body,
      },
      {
        onSuccess: (created) => {
          toast.success(`${created.number} saved as a draft.`);
          if (lead.status === 'new' || lead.status === 'follow_up')
            updateEnquiry({ enquiry: lead, patch: { status: 'quoted' } });
          onSaved(created);
        },
        onError,
      },
    );
  };

  return (
    <div className="space-y-4">
      {editable && (
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-title`}>Quote for</Label>
          <Input
            id={`${idPrefix}-title`}
            value={title}
            placeholder={lead.need || 'e.g. Goa holiday, 4 nights for 2 adults'}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
        </div>
      )}
      <QuoteLinesEditor lines={lines} onChange={setLines} disabled={!editable} />
      <div className="grid gap-4 sm:grid-cols-[1fr_17rem]">
        <OverallDiscountField
          id={`${idPrefix}-discount`}
          value={discount}
          onChange={setDiscount}
          disabled={!editable}
        />
        <QuoteTotalsSummary totals={totals} />
      </div>
      {problem && <InlineAlert>{problem}</InlineAlert>}
      {editable && (
        <div className="flex justify-end gap-2">
          {onCancel && (
            <Button variant="ghost" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button onClick={save} disabled={saving}>
            <Check aria-hidden />
            {saving ? 'Saving…' : quote ? 'Save quote' : 'Save draft quote'}
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * The lead's quote: edit the items and the overall discount (₹ or %), see the owner-approval
 * warning above the limit, and take an advance against the quote or the lead.
 */
export function LeadQuoteTab({
  lead,
  quotes,
  advances,
  canEdit,
}: {
  lead: LeadRow;
  /** This lead's quotes, newest first. */
  quotes: readonly Quote[];
  advances: readonly Advance[];
  canEdit: boolean;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const selected = quotes.find((quote) => quote.id === selectedId) ?? quotes[0];
  const showForm = creating || !selected;
  const advanceTotal = advances.reduce((sum, advance) => sum + advance.amountPaise, 0);

  return (
    <div className="space-y-4">
      {quotes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {quotes.map((quote) => (
            <Button
              key={quote.id}
              size="sm"
              variant={!creating && quote.id === selected?.id ? 'secondary' : 'ghost'}
              aria-pressed={!creating && quote.id === selected?.id}
              onClick={() => {
                setSelectedId(quote.id);
                setCreating(false);
              }}
            >
              {quote.number}
            </Button>
          ))}
          {canEdit && (
            <Button
              size="sm"
              variant={creating ? 'secondary' : 'outline'}
              onClick={() => {
                setCreating(true);
              }}
            >
              <FilePlus2 aria-hidden />
              New quote
            </Button>
          )}
        </div>
      )}

      {showForm ? (
        canEdit ? (
          <div className="space-y-3">
            {quotes.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No quote for this lead yet. Add the items to draft one, or{' '}
                <Link
                  className="underline underline-offset-4"
                  to={newQuoteHref('requested', { contactId: lead.contactId, enquiryId: lead.id })}
                >
                  <FileQuestion aria-hidden className="inline size-3.5" /> request a quote
                </Link>{' '}
                for an admin to price.
              </p>
            )}
            <QuoteForm
              key="new"
              lead={lead}
              quote={null}
              canEdit={canEdit}
              onSaved={(quote) => {
                setSelectedId(quote.id);
                setCreating(false);
              }}
              onCancel={
                quotes.length > 0
                  ? () => {
                      setCreating(false);
                    }
                  : undefined
              }
            />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No quote for this lead yet.</p>
        )
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm">
            <span className="font-medium">
              {selected.number} · {selected.title}
            </span>
            <QuoteStatusBadge status={selected.status} />
            {selected.validUntil && (
              <span className="text-xs text-muted-foreground">
                Valid until {formatDate(selected.validUntil)}
              </span>
            )}
            <span className="ml-auto font-semibold tabular-nums">
              {formatCurrency(selected.total)}
            </span>
            <Button size="sm" variant="ghost" asChild>
              <Link to={`${paths.quotations}/${selected.id}`}>
                <ExternalLink aria-hidden />
                Open quote
              </Link>
            </Button>
          </div>
          {!EDITABLE_STATUSES.includes(selected.status) && (
            <p className="text-xs text-muted-foreground">
              This quote is {selected.status.replace('_', ' ')}, so its items can no longer change.
              Open it to send it or record the customer’s answer.
            </p>
          )}
          <QuoteForm
            key={`${selected.id}-${selected.updatedAt}`}
            lead={lead}
            quote={selected}
            canEdit={canEdit}
            onSaved={() => undefined}
          />
        </div>
      )}

      <section className="space-y-2 border-t pt-4" aria-label="Advance">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-medium">Advance</h3>
          {advanceTotal > 0 && (
            <Badge variant="human" className="tabular-nums">
              {formatPaise(advanceTotal)} taken
            </Badge>
          )}
          {canEdit && (
            <Button
              size="sm"
              variant="outline"
              className="ml-auto"
              onClick={() => {
                setAdvanceOpen(true);
              }}
            >
              <HandCoins aria-hidden />
              Take advance
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {advanceTotal > 0
            ? 'See the Payment tab for each advance and what is left to collect.'
            : 'No advance taken yet. Take one against this quote or the lead as a whole.'}
        </p>
      </section>

      <AdvanceDialog
        open={advanceOpen}
        onOpenChange={setAdvanceOpen}
        lead={lead}
        quotes={quotes}
        advances={advances}
        initialQuoteId={creating ? undefined : selected?.id}
      />
    </div>
  );
}
