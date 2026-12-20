import { FilePlus2, FileQuestion, Repeat } from 'lucide-react';
import { Link } from 'react-router-dom';

import { InlineAlert } from '@/components/feedback/inline-alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useUserLookup } from '@/features/auth';
import { newQuoteHref } from '@/features/quotes';
import { formatDateTime } from '@/lib/format';
import { errorMessage } from '@/services';

import { ENQUIRY_STATUSES } from '../constants';
import { useLeadEnquiries } from '../hooks/use-enquiries';

/**
 * A contact's leads, newest first. The first time someone asks is Lead #1; each later enquiry
 * from the same person is the next number, so their history reads like a list of transactions.
 */
export function ContactLeadsPanel({ contactId, canEdit }: { contactId: string; canEdit: boolean }) {
  const { data, isPending, error } = useLeadEnquiries();
  const users = useUserLookup();
  const leads = (data ?? [])
    .filter((enquiry) => enquiry.contactId === contactId)
    .sort((a, b) => b.seq - a.seq);

  if (error) return <InlineAlert>{errorMessage(error, 'Couldn’t load the leads.')}</InlineAlert>;
  if (isPending) return <Skeleton className="h-20 w-full" />;
  if (leads.length === 0)
    return <p className="text-sm text-muted-foreground">No leads for this contact yet.</p>;

  return (
    <div className="space-y-3">
      {leads.length > 1 && (
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Repeat aria-hidden className="size-3.5" />
          Asked {leads.length} times. A new lead with the same email is added as the next one.
        </p>
      )}
      <ul className="divide-y rounded-lg border">
        {leads.map((lead) => {
          const status = ENQUIRY_STATUSES.find((entry) => entry.value === lead.status);
          const open = lead.status !== 'won' && lead.status !== 'lost';
          const owner = lead.ownerId ? users.get(lead.ownerId)?.name : undefined;
          return (
            <li key={lead.id} className="space-y-2 px-3 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">Lead #{lead.seq}</span>
                <Badge variant={status?.variant ?? 'secondary'}>
                  {status?.label ?? lead.status}
                </Badge>
                <span className="ml-auto text-xs text-muted-foreground">
                  {formatDateTime(lead.createdAt)}
                </span>
              </div>
              {(lead.need || lead.message) && <p>{lead.need || lead.message}</p>}
              <p className="text-xs text-muted-foreground">
                {[lead.source && `From ${lead.source}`, owner && `With ${owner}`]
                  .filter(Boolean)
                  .join(' · ') || 'No source noted'}
                {lead.status === 'lost' && lead.lostReason && ` · Lost: ${lead.lostReason}`}
              </p>
              {canEdit && open && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" asChild>
                    <Link to={newQuoteHref('given', { contactId, enquiryId: lead.id })}>
                      <FilePlus2 aria-hidden />
                      Give a quote
                    </Link>
                  </Button>
                  <Button size="sm" variant="ghost" asChild>
                    <Link to={newQuoteHref('requested', { contactId, enquiryId: lead.id })}>
                      <FileQuestion aria-hidden />
                      Request a quote
                    </Link>
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
