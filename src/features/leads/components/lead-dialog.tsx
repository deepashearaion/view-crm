import { CalendarDays, Mail, MapPin, Megaphone, Pencil, Phone, UserRound } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useUserLookup } from '@/features/auth';
import {
  ContactReachButtons,
  ContactSheet,
  ContactTimeline,
  ENQUIRY_STATUSES,
  TemperatureBadge,
  enquiryStatusLabel,
  useContactCity,
  useUpdateEnquiry,
  type ContactSheetState,
  type EnquiryStatus,
} from '@/features/contacts';
import { advancesForLead, useAdvances, useQuotes } from '@/features/quotes';
import { ContactTasksPanel } from '@/features/tasks';
import { mailtoHref, telHref } from '@/lib/contact-links';
import { formatDate, formatDateTime, initials } from '@/lib/format';
import { errorMessage } from '@/services';

import type { LeadRow } from './lead-columns';
import { LeadPaymentTab } from './lead-payment-tab';
import { LeadQuoteTab } from './lead-quote-tab';

const LEAD_DIALOG_TABS = [
  { value: 'details', label: 'Lead details' },
  { value: 'quote', label: 'Quote' },
  { value: 'tasks', label: 'Tasks' },
  { value: 'call_text', label: 'Call / Text' },
  { value: 'activity', label: 'Activity' },
  { value: 'reminder', label: 'Reminder' },
  { value: 'payment', label: 'Payment' },
] as const;

type LeadDialogTab = (typeof LEAD_DIALOG_TABS)[number]['value'];

function Fact({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Phone;
  label: string;
  children: ReactNode;
}) {
  const empty = children === '' || children === null || children === undefined;
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="sr-only">{label}: </span>
      <span className={empty ? 'text-muted-foreground' : 'truncate'}>
        {empty ? `No ${label.toLowerCase()}` : children}
      </span>
    </div>
  );
}

function StageSelect({
  lead,
  canEdit,
  onLose,
}: {
  lead: LeadRow;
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
              toast.error(errorMessage(error, 'Couldn’t change the stage.'));
            },
          },
        );
      }}
    >
      <SelectTrigger size="sm" aria-label="Stage" className="h-7">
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

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words whitespace-pre-wrap">
        {children === '' || children === null || children === undefined ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          children
        )}
      </dd>
    </div>
  );
}

/** What the lead asked for, where it came from, and notes on it (editable). */
function LeadDetailsTab({ lead, canEdit }: { lead: LeadRow; canEdit: boolean }) {
  const update = useUpdateEnquiry();
  const [need, setNeed] = useState(lead.need);
  const [notes, setNotes] = useState(lead.notes);
  const changed = need.trim() !== lead.need || notes.trim() !== lead.notes;

  return (
    <div className="space-y-5">
      {canEdit ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            update.mutate(
              { enquiry: lead, patch: { need: need.trim(), notes: notes.trim() } },
              {
                onSuccess: () => {
                  toast.success(`Lead #${String(lead.seq)} saved.`);
                },
                onError: (error) => {
                  toast.error(errorMessage(error, 'Couldn’t save the lead.'));
                },
              },
            );
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="lead-need">Looking for</Label>
            <Textarea
              id="lead-need"
              rows={2}
              value={need}
              placeholder="Destination, dates, people, budget…"
              onChange={(event) => {
                setNeed(event.target.value);
              }}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lead-notes">Notes on this lead</Label>
            <Textarea
              id="lead-notes"
              rows={3}
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
              }}
            />
          </div>
          {changed && (
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setNeed(lead.need);
                  setNotes(lead.notes);
                }}
              >
                Undo
              </Button>
              <Button type="submit" size="sm" disabled={update.isPending}>
                {update.isPending ? 'Saving…' : 'Save'}
              </Button>
            </div>
          )}
        </form>
      ) : null}
      <dl className="divide-y">
        {!canEdit && <Detail label="Looking for">{lead.need}</Detail>}
        {lead.message && <Detail label="Their message">{lead.message}</Detail>}
        <Detail label="Lead score">
          <TemperatureBadge contact={lead.contact} />
        </Detail>
        <Detail label="Channel">{lead.channel.replace(/_/g, ' ')}</Detail>
        <Detail label="Received">{formatDateTime(lead.createdAt)}</Detail>
        {lead.status === 'lost' && <Detail label="Lost because">{lead.lostReason}</Detail>}
        {!canEdit && <Detail label="Notes">{lead.notes}</Detail>}
        {lead.contact.notes && <Detail label="Contact notes">{lead.contact.notes}</Detail>}
      </dl>
    </div>
  );
}

interface LeadDialogProps {
  lead: LeadRow | null;
  onOpenChange: (open: boolean) => void;
  canEdit: boolean;
  /** Asks why before marking the lead lost. */
  onLose: (lead: LeadRow) => void;
}

/**
 * One lead in a popup: the contact's basics at the top (avatar, name, phone, email, city,
 * source, owner, lead since, stage, Edit), then tabs for the lead's details, quote, tasks,
 * calls and texts, activity, reminders and payments.
 */
export function LeadDialog({ lead, onOpenChange, canEdit, onLose }: LeadDialogProps) {
  const users = useUserLookup();
  const { cityOf } = useContactCity();
  const { data: allQuotes } = useQuotes({ enabled: lead !== null });
  const { data: allAdvances } = useAdvances({ enabled: lead !== null });
  const [tab, setTab] = useState<LeadDialogTab>('details');
  const [sheet, setSheet] = useState<ContactSheetState>({ mode: 'closed' });

  const quotes = lead
    ? (allQuotes ?? [])
        .filter((quote) => quote.contactId === lead.contactId && quote.enquirySeq === lead.seq)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];
  const advances = lead ? advancesForLead(allAdvances ?? [], lead.contactId, lead.seq) : [];
  const owner = lead?.ownerId ? users.get(lead.ownerId)?.name : undefined;
  const city = lead ? cityOf(lead.contactId) : '';

  return (
    <>
      <Dialog
        open={lead !== null}
        onOpenChange={(open) => {
          if (!open) setTab('details');
          onOpenChange(open);
        }}
      >
        <DialogContent className="flex h-[min(90vh,880px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
          {lead && (
            <>
              <DialogHeader className="space-y-3 border-b px-6 py-5 pr-12">
                <div className="flex items-start gap-4">
                  <Avatar className="size-12">
                    <AvatarFallback className="text-base font-medium">
                      {initials(lead.contact.fullName || lead.contact.mobile || '?')}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <DialogTitle className="text-lg">
                        {lead.contact.fullName || 'Unnamed lead'}
                      </DialogTitle>
                      <span className="text-sm text-muted-foreground">Lead #{lead.seq}</span>
                      <StageSelect
                        lead={lead}
                        canEdit={canEdit}
                        onLose={() => {
                          onLose(lead);
                        }}
                      />
                    </div>
                    <DialogDescription className="sr-only">
                      Lead details, quote, tasks, calls and texts, activity, reminders and payments.
                    </DialogDescription>
                    <div className="grid gap-x-6 gap-y-1.5 pt-1 sm:grid-cols-2 lg:grid-cols-3">
                      <Fact icon={Phone} label="Phone">
                        {lead.contact.mobile && (
                          <a
                            href={telHref(lead.contact.mobile)}
                            className="underline-offset-4 hover:underline"
                          >
                            {lead.contact.mobile}
                          </a>
                        )}
                      </Fact>
                      <Fact icon={Mail} label="Email">
                        {lead.contact.email && (
                          <a
                            href={mailtoHref(lead.contact.email)}
                            className="underline-offset-4 hover:underline"
                          >
                            {lead.contact.email}
                          </a>
                        )}
                      </Fact>
                      <Fact icon={MapPin} label="City">
                        {city}
                      </Fact>
                      <Fact icon={Megaphone} label="Source">
                        {lead.source || lead.contact.source}
                      </Fact>
                      <Fact icon={UserRound} label="Owner">
                        {owner}
                      </Fact>
                      <Fact icon={CalendarDays} label="Lead since">
                        Lead since {formatDate(lead.createdAt)}
                      </Fact>
                    </div>
                  </div>
                  {canEdit && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSheet({ mode: 'edit', id: lead.contactId });
                      }}
                    >
                      <Pencil aria-hidden />
                      Edit
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 sm:pl-16">
                  <ContactReachButtons
                    name={lead.contact.fullName}
                    mobile={lead.contact.mobile}
                    email={lead.contact.email}
                  />
                </div>
              </DialogHeader>

              <Tabs
                value={tab}
                onValueChange={(value) => {
                  setTab(value as LeadDialogTab);
                }}
                className="min-h-0 flex-1 gap-0"
              >
                <div className="border-b px-6 py-2">
                  <TabsList className="max-w-full flex-wrap">
                    {LEAD_DIALOG_TABS.map((entry) => (
                      <TabsTrigger key={entry.value} value={entry.value}>
                        {entry.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </div>
                <ScrollArea className="min-h-0 flex-1">
                  <div className="p-6">
                    <TabsContent value="details">
                      <LeadDetailsTab
                        key={`${lead.id}-${lead.updatedAt}`}
                        lead={lead}
                        canEdit={canEdit}
                      />
                    </TabsContent>
                    <TabsContent value="quote">
                      <LeadQuoteTab
                        lead={lead}
                        quotes={quotes}
                        advances={advances}
                        canEdit={canEdit}
                      />
                    </TabsContent>
                    <TabsContent value="tasks">
                      <ContactTasksPanel
                        contactId={lead.contactId}
                        canEdit={canEdit}
                        mode="tasks"
                      />
                    </TabsContent>
                    <TabsContent value="call_text">
                      <ContactTimeline
                        contactId={lead.contactId}
                        canEdit={canEdit}
                        view="call_text"
                      />
                    </TabsContent>
                    <TabsContent value="activity">
                      <ContactTimeline contactId={lead.contactId} canEdit={canEdit} />
                    </TabsContent>
                    <TabsContent value="reminder">
                      <ContactTasksPanel
                        contactId={lead.contactId}
                        canEdit={canEdit}
                        mode="reminders"
                      />
                    </TabsContent>
                    <TabsContent value="payment">
                      <LeadPaymentTab
                        lead={lead}
                        quotes={quotes}
                        advances={advances}
                        canEdit={canEdit}
                      />
                    </TabsContent>
                  </div>
                </ScrollArea>
              </Tabs>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit the contact on top of the popup; saving or cancelling comes back to it. */}
      <ContactSheet
        state={sheet}
        onStateChange={(next) => {
          setSheet(next.mode === 'edit' ? next : { mode: 'closed' });
        }}
      />
    </>
  );
}
