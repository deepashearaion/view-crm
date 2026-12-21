import { FilePlus2, FileQuestion, Repeat } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { InlineAlert } from '@/components/feedback/inline-alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { useAccess, useUserLookup, useUsers } from '@/features/auth';
import { newQuoteHref } from '@/features/quotes';
import { formatDateTime } from '@/lib/format';
import { errorMessage } from '@/services';

import { ENQUIRY_STATUSES, enquiryStatusLabel } from '../constants';
import { useUpdateContact } from '../hooks/use-contacts';
import { useLeadEnquiries, useUpdateEnquiry } from '../hooks/use-enquiries';
import type { Enquiry, EnquiryStatus } from '../types';

const UNASSIGNED = 'unassigned';

/**
 * Who handles the lead, changeable in place. Moving the contact's newest lead also moves the
 * contact, so the new owner can see it and it shows under their name in the contact list.
 */
function LeadOwnerSelect({ lead, isNewest }: { lead: Enquiry; isNewest: boolean }) {
  const { data: users = [] } = useUsers();
  const updateEnquiry = useUpdateEnquiry();
  const updateContact = useUpdateContact();
  return (
    <Select
      value={lead.ownerId ?? UNASSIGNED}
      disabled={updateEnquiry.isPending}
      onValueChange={(value) => {
        const ownerId = value === UNASSIGNED ? null : Number(value);
        const name = users.find((user) => user.id === value)?.name;
        updateEnquiry.mutate(
          { enquiry: lead, patch: { owner_id: ownerId } },
          {
            onSuccess: () => {
              toast.success(
                name
                  ? `Lead #${String(lead.seq)} assigned to ${name}.`
                  : `Lead #${String(lead.seq)} is now unassigned.`,
              );
              // The contact API keeps its owner when sent nothing: only send a real owner.
              if (isNewest && ownerId !== null)
                updateContact.mutate({ id: lead.contactId, body: { lead_owner_id: ownerId } });
            },
            onError: (error) => {
              toast.error(errorMessage(error, 'Couldn’t reassign this lead.'));
            },
          },
        );
      }}
    >
      <SelectTrigger size="sm" aria-label={`Owner of lead #${String(lead.seq)}`} className="h-7">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
        {users.map((user) => (
          <SelectItem key={user.id} value={user.id}>
            {user.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The lead's status, changeable in place. Lost asks for a reason first. */
function LeadStatusSelect({
  lead,
  canEdit,
  onLose,
}: {
  lead: Enquiry;
  canEdit: boolean;
  onLose: () => void;
}) {
  const { mutate, isPending } = useUpdateEnquiry();
  const entry = ENQUIRY_STATUSES.find((item) => item.value === lead.status);
  if (!canEdit)
    return <Badge variant={entry?.variant ?? 'secondary'}>{entry?.label ?? lead.status}</Badge>;
  return (
    <Select
      value={lead.status}
      disabled={isPending}
      onValueChange={(value) => {
        const status = value as EnquiryStatus;
        if (status === 'lost') {
          onLose();
          return;
        }
        mutate(
          { enquiry: lead, patch: { status } },
          {
            onSuccess: () => {
              toast.success(`Lead #${String(lead.seq)} is now ${enquiryStatusLabel(status)}.`);
            },
            onError: (error) => {
              toast.error(errorMessage(error, 'Couldn’t change the status.'));
            },
          },
        );
      }}
    >
      <SelectTrigger size="sm" aria-label={`Status of lead #${String(lead.seq)}`} className="h-7">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ENQUIRY_STATUSES.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            <Badge variant={item.variant}>{item.label}</Badge>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * A contact's leads, newest first. The first time someone asks is Lead #1; each later enquiry
 * from the same person is the next number, so their history reads like a list of transactions.
 */
export function ContactLeadsPanel({ contactId, canEdit }: { contactId: string; canEdit: boolean }) {
  const { data, isPending, error } = useLeadEnquiries();
  const users = useUserLookup();
  // Like the contact form: only org-wide edit access may hand a lead to someone else.
  const canReassign = useAccess().canAll('contacts', 'edit');
  const { mutate: updateEnquiry, isPending: updating } = useUpdateEnquiry();
  const [losing, setLosing] = useState<Enquiry | null>(null);
  const [lostReason, setLostReason] = useState('');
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
          const open = lead.status !== 'won' && lead.status !== 'lost';
          const owner = lead.ownerId ? users.get(lead.ownerId)?.name : undefined;
          return (
            <li key={lead.id} className="space-y-2 px-3 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">Lead #{lead.seq}</span>
                <LeadStatusSelect
                  lead={lead}
                  canEdit={canEdit}
                  onLose={() => {
                    setLostReason('');
                    setLosing(lead);
                  }}
                />
                {canReassign && <LeadOwnerSelect lead={lead} isNewest={lead === leads[0]} />}
                <span className="ml-auto text-xs text-muted-foreground">
                  {formatDateTime(lead.createdAt)}
                </span>
              </div>
              {(lead.need || lead.message) && <p>{lead.need || lead.message}</p>}
              <p className="text-xs text-muted-foreground">
                {[lead.source && `From ${lead.source}`, !canReassign && owner && `With ${owner}`]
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

      <Dialog
        open={losing !== null}
        onOpenChange={(next) => {
          if (!next) setLosing(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark Lead #{losing?.seq} as lost?</DialogTitle>
            <DialogDescription>
              Only this lead closes. The contact stays, and if they ask again it becomes their next
              lead.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="contact-lead-lost-reason">Why was it lost? (optional)</Label>
            <Textarea
              id="contact-lead-lost-reason"
              rows={3}
              value={lostReason}
              placeholder="Price, went with someone else, dates changed…"
              onChange={(event) => {
                setLostReason(event.target.value);
              }}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setLosing(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={updating}
              onClick={() => {
                if (!losing) return;
                const lead = losing;
                updateEnquiry(
                  { enquiry: lead, patch: { status: 'lost', lost_reason: lostReason.trim() } },
                  {
                    onSuccess: () => {
                      toast.success(`Lead #${String(lead.seq)} marked as lost.`);
                      setLosing(null);
                    },
                    onError: (error) => {
                      toast.error(errorMessage(error, 'Couldn’t change this lead.'));
                    },
                  },
                );
              }}
            >
              Mark as lost
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
