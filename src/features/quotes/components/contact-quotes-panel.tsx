import { FilePlus2, FileQuestion } from 'lucide-react';
import { Link } from 'react-router-dom';

import { InlineAlert } from '@/components/feedback/inline-alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency, formatRelativeTime } from '@/lib/format';
import { paths } from '@/routes/paths';
import { errorMessage } from '@/services';

import { useQuotes } from '../hooks/use-quotes';
import { newQuoteHref } from '../links';

import { QuoteStatusBadge } from './quote-status-badge';

/** A contact's quotes, newest first, with buttons to give or request another. */
export function ContactQuotesPanel({
  contactId,
  canEdit,
}: {
  contactId: string;
  canEdit: boolean;
}) {
  const { data, isPending, error } = useQuotes();
  const quotes = (data ?? [])
    .filter((quote) => quote.contactId === contactId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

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
            <li key={quote.id}>
              <Link
                to={`${paths.quotations}/${quote.id}`}
                className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted/60"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {quote.number} · {quote.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {quote.enquirySeq ? `Lead #${String(quote.enquirySeq)} · ` : ''}
                    Updated {formatRelativeTime(quote.updatedAt)}
                  </span>
                </span>
                <QuoteStatusBadge status={quote.status} />
                <span className="font-medium tabular-nums">{formatCurrency(quote.total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
