import { Download, FilePlus2, FileQuestion, Send } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { InlineAlert } from '@/components/feedback/inline-alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useContacts } from '@/features/contacts';
import { useBillingProfile } from '@/features/onboarding';
import { formatCurrency, formatRelativeTime } from '@/lib/format';
import { paths } from '@/routes/paths';
import { errorMessage } from '@/services';

import { useDecideQuote, useQuotes } from '../hooks/use-quotes';
import { newQuoteHref } from '../links';
import { printQuote } from '../print';
import type { Quote } from '../types';

import { QuoteSendDialog } from './quote-send-dialog';
import { QuoteStatusBadge } from './quote-status-badge';

/** A quote can go to the customer once it is a draft or approved, and has lines. */
const sendable = (quote: Quote) =>
  (quote.status === 'draft' || quote.status === 'approved' || quote.status === 'sent') &&
  quote.lines.length > 0;

/**
 * A contact's quotes, newest first, with buttons to give or request another, and to download
 * or send each one.
 */
export function ContactQuotesPanel({
  contactId,
  canEdit,
}: {
  contactId: string;
  canEdit: boolean;
}) {
  const { data, isPending, error } = useQuotes();
  const { data: contacts } = useContacts();
  const { data: profile } = useBillingProfile();
  const decide = useDecideQuote();
  const [sending, setSending] = useState<Quote | null>(null);
  const contact = contacts?.find((item) => item.id === contactId);
  const quotes = (data ?? [])
    .filter((quote) => quote.contactId === contactId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const download = (quote: Quote) => {
    if (quote.lines.length === 0) {
      toast.info(`${quote.number} has no lines yet, so there is nothing to print.`);
      return;
    }
    printQuote(quote, contact, profile);
    toast.info('Choose “Save as PDF” in the print dialog to download it.');
  };

  return (
    <div className="space-y-3">
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" asChild>
            <Link to={newQuoteHref('given', { contactId })}>
              <FilePlus2 aria-hidden />
              Give a quote
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link to={newQuoteHref('requested', { contactId })}>
              <FileQuestion aria-hidden />
              Request a quote
            </Link>
          </Button>
        </div>
      )}
      {error ? (
        <InlineAlert>{errorMessage(error, 'Couldn’t load quotes.')}</InlineAlert>
      ) : isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : quotes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No quotes for this contact yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {quotes.map((quote) => (
            <li key={quote.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <Link
                to={`${paths.quotations}/${quote.id}`}
                className="min-w-0 flex-1 rounded-sm hover:underline"
              >
                <span className="block truncate font-medium">
                  {quote.number} · {quote.title}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {quote.enquirySeq ? `Lead #${String(quote.enquirySeq)} · ` : ''}
                  {quote.sentAt
                    ? `Sent ${formatRelativeTime(quote.sentAt)}${quote.sentVia ? ` by ${quote.sentVia}` : ''}`
                    : `Updated ${formatRelativeTime(quote.updatedAt)}`}
                </span>
              </Link>
              <QuoteStatusBadge status={quote.status} />
              <span className="w-24 shrink-0 text-right font-medium tabular-nums">
                {formatCurrency(quote.total)}
              </span>
              <div className="flex shrink-0 gap-0.5">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Download ${quote.number} as PDF`}
                  title="Download PDF"
                  disabled={quote.lines.length === 0}
                  onClick={() => {
                    download(quote);
                  }}
                >
                  <Download aria-hidden />
                </Button>
                {canEdit && sendable(quote) ? (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Send ${quote.number} to the customer`}
                    title={quote.status === 'sent' ? 'Send again' : 'Send to customer'}
                    onClick={() => {
                      setSending(quote);
                    }}
                  >
                    <Send aria-hidden />
                  </Button>
                ) : (
                  canEdit && <span className="size-8" aria-hidden />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {sending && (
        <QuoteSendDialog
          open
          onOpenChange={(open) => {
            if (!open) setSending(null);
          }}
          quote={sending}
          contact={contact}
          pending={decide.isPending}
          onSent={(via) => {
            const quote = sending;
            // A quote already sent only needs the message again, not a second "sent".
            if (quote.status === 'sent') {
              toast.success(`${quote.number} shared again.`);
              setSending(null);
              return;
            }
            decide.mutate(
              { id: quote.id, decision: 'send', body: { via } },
              {
                onSuccess: () => {
                  toast.success(`${quote.number} marked as sent.`);
                  setSending(null);
                },
                onError: (mutationError) => {
                  toast.error(errorMessage(mutationError, 'Couldn’t mark the quote as sent.'));
                },
              },
            );
          }}
        />
      )}
    </div>
  );
}
