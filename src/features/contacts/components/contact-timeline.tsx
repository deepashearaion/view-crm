import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowRightLeft,
  BellOff,
  ChevronDown,
  CircleCheck,
  CirclePause,
  CircleX,
  Copy,
  FileText,
  FileX,
  Gauge,
  Handshake,
  History,
  ListTodo,
  Mail,
  MessageSquare,
  Milestone,
  Phone,
  Send,
  StickyNote,
  Trophy,
  UserCheck,
  UserPlus,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch, type FieldPath } from 'react-hook-form';
import { toast } from 'sonner';

import { EmptyState } from '@/components/feedback/empty-state';
import { InlineAlert } from '@/components/feedback/inline-alert';
import { FormDateTimePicker } from '@/components/form/form-date-time-picker';
import { FormSelect, type SelectOption } from '@/components/form/form-select';
import { FormTextarea } from '@/components/form/form-textarea';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import { useUserLookup } from '@/features/auth';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { applyProblem, errorMessage } from '@/services';

import { CALL_TEXT_SOURCES, callTextSourceOf, toActivityRequest } from '../activity-log';
import { useContactTimeline, useLogActivity } from '../hooks/use-contacts';
import { activityFormSchema } from '../schemas';
import type {
  Activity,
  ActivityChannel,
  ActivityFormOutput,
  ActivityFormValues,
  ActivityKind,
} from '../types';

const KIND_ICONS: Record<ActivityKind, LucideIcon> = {
  captured: UserPlus,
  duplicate_captured: Copy,
  message: MessageSquare,
  note: StickyNote,
  call: Phone,
  email: Mail,
  score_changed: Gauge,
  owner_assigned: UserCheck,
  lifecycle_changed: Milestone,
  task_created: ListTodo,
  task_completed: CircleCheck,
  deal_created: Handshake,
  deal_stage_changed: ArrowRightLeft,
  deal_won: Trophy,
  deal_lost: CircleX,
  nurture_enrolled: Workflow,
  nurture_stopped: CirclePause,
  opted_out: BellOff,
  invoice_issued: FileText,
  invoice_sent: Send,
  invoice_cancelled: FileX,
};

const CHANNEL_LABELS: Record<ActivityChannel, string> = {
  web_form: 'Web form',
  whatsapp: 'WhatsApp',
  email: 'Email',
  phone: 'Phone',
  manual: 'Manual',
  api: 'API',
  system: 'System',
};

const KIND_LABELS: Partial<Record<ActivityKind, string>> = {
  note: 'Note',
  call: 'Call',
  email: 'Email',
  message: 'Message',
};

function ActivityItem({ activity }: { activity: Activity }) {
  const users = useUserLookup();
  const [open, setOpen] = useState(false);
  // Unknown kinds from a newer API fall back to a generic icon.
  const Icon = (KIND_ICONS as Partial<Record<string, LucideIcon>>)[activity.kind] ?? History;
  const actor = activity.actorUserId ? users.get(activity.actorUserId)?.name : undefined;
  const meta = [
    activity.channel ? CHANNEL_LABELS[activity.channel] : null,
    activity.direction === 'inbound'
      ? 'Inbound'
      : activity.direction === 'outbound'
        ? 'Outbound'
        : null,
    actor ?? (activity.channel === 'system' ? null : activity.actorUserId ? 'Unknown user' : null),
  ].filter(Boolean);
  const summary =
    activity.summary || KIND_LABELS[activity.kind] || activity.kind.replace(/_/g, ' ');
  // Notes, calls and texts logged by hand show their notes straight away.
  const inline = activity.kind === 'note' || activity.kind === 'call' || activity.kind === 'email';

  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      <span
        aria-hidden
        className="absolute top-8 bottom-0 left-4 w-px bg-border [li:last-child>&]:hidden"
      />
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-muted/50">
        <Icon aria-hidden className="size-4 text-muted-foreground" />
      </span>
      <Collapsible open={open} onOpenChange={setOpen} className="min-w-0 flex-1 pt-1">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 text-sm font-medium break-words">{summary}</p>
          <time
            dateTime={activity.occurredAt}
            title={formatDateTime(activity.occurredAt)}
            className="shrink-0 text-xs text-muted-foreground"
          >
            {formatRelativeTime(activity.occurredAt)}
          </time>
        </div>
        {meta.length > 0 && <p className="text-xs text-muted-foreground">{meta.join(' · ')}</p>}
        {activity.body && inline && (
          <p className="mt-1 text-sm whitespace-pre-wrap text-foreground/90">{activity.body}</p>
        )}
        {activity.body && !inline && (
          <>
            <CollapsibleTrigger asChild>
              <Button variant="link" size="sm" className="h-auto px-0 text-xs">
                {open ? 'Hide details' : 'Show details'}
                <ChevronDown
                  aria-hidden
                  className={open ? 'rotate-180 transition-transform' : 'transition-transform'}
                />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <p className="mt-1 rounded-lg bg-muted/50 p-3 text-sm whitespace-pre-wrap">
                {activity.body}
              </p>
            </CollapsibleContent>
          </>
        )}
      </Collapsible>
    </li>
  );
}

const kindOptions: SelectOption[] = [
  { value: 'note', label: 'Note' },
  { value: 'call_text', label: 'Call / Text' },
];
const sourceOptions: SelectOption[] = CALL_TEXT_SOURCES.map(({ value, label }) => ({
  value,
  label,
}));

const emptyActivity = (kind: ActivityFormValues['kind']): ActivityFormValues => ({
  kind,
  occurredAt: new Date(),
  // Ignored for notes; set so switching to Call / Text starts on Call.
  source: 'call',
  notes: '',
});

/**
 * Log a note (just the notes) or a call / text (when, how and notes). `fixedKind` hides the type
 * choice, for the Call / Text tab.
 */
function LogActivityForm({
  contactId,
  fixedKind,
}: {
  contactId: string;
  fixedKind?: ActivityFormValues['kind'];
}) {
  const logActivity = useLogActivity();
  const form = useForm<ActivityFormValues, unknown, ActivityFormOutput>({
    resolver: zodResolver(activityFormSchema),
    defaultValues: emptyActivity(fixedKind ?? 'note'),
  });
  const kind = useWatch({ control: form.control, name: 'kind' });

  const onSubmit = form.handleSubmit((values) => {
    logActivity.mutate(
      { id: contactId, body: toActivityRequest(values) },
      {
        onSuccess: () => {
          toast.success(values.kind === 'note' ? 'Note added.' : 'Call / text logged.');
          form.reset({ ...emptyActivity(values.kind), source: values.source });
        },
        onError: (error) => {
          applyProblem(error, (field, fieldError) => {
            const name = field === 'body' ? 'notes' : field;
            form.setError(name as FieldPath<ActivityFormValues>, fieldError);
          });
        },
      },
    );
  });

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="space-y-3 rounded-lg border p-3"
      aria-label={kind === 'note' ? 'Add a note' : 'Log a call or text'}
    >
      {logActivity.isError && (
        <InlineAlert>{errorMessage(logActivity.error, 'Couldn’t log the activity.')}</InlineAlert>
      )}
      {!fixedKind && (
        <FormSelect control={form.control} name="kind" label="Type" options={kindOptions} />
      )}
      {kind === 'call_text' && (
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <FormDateTimePicker control={form.control} name="occurredAt" label="Date and time" />
          <FormSelect control={form.control} name="source" label="Source" options={sourceOptions} />
        </div>
      )}
      <FormTextarea
        control={form.control}
        name="notes"
        label="Notes"
        rows={3}
        placeholder={kind === 'note' ? 'Write a note…' : 'What was said, what happens next…'}
      />
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={logActivity.isPending}>
          {logActivity.isPending ? 'Saving…' : kind === 'note' ? 'Add note' : 'Log call / text'}
        </Button>
      </div>
    </form>
  );
}

/**
 * Activity timeline for a contact with "Load more" and (for editors) a log form. `view`
 * `call_text` shows only calls and texts, with a form for logging one.
 */
export function ContactTimeline({
  contactId,
  canEdit,
  view = 'all',
}: {
  contactId: string;
  canEdit: boolean;
  view?: 'all' | 'call_text';
}) {
  const timeline = useContactTimeline(contactId);
  const all = timeline.data?.pages.flat() ?? [];
  const activities =
    view === 'call_text' ? all.filter((activity) => callTextSourceOf(activity) !== null) : all;

  return (
    <section
      className="space-y-4"
      aria-label={view === 'call_text' ? 'Calls and texts' : 'Activity'}
    >
      {canEdit && (
        <LogActivityForm
          contactId={contactId}
          fixedKind={view === 'call_text' ? 'call_text' : undefined}
        />
      )}
      {timeline.isPending ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-10" />
          ))}
        </div>
      ) : timeline.isError ? (
        <InlineAlert>
          {errorMessage(timeline.error, 'Couldn’t load the timeline.')}{' '}
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={() => void timeline.refetch()}
          >
            Retry
          </Button>
        </InlineAlert>
      ) : activities.length === 0 && !timeline.hasNextPage ? (
        <EmptyState
          icon={History}
          title={view === 'call_text' ? 'No calls or texts yet' : 'No activity yet'}
          description={
            view === 'call_text'
              ? 'Calls, WhatsApp, SMS and emails with this person will show up here.'
              : 'Calls, texts, notes and lead events will show up here.'
          }
          className="border-none py-6"
        />
      ) : (
        <>
          <ol>
            {activities.map((activity) => (
              <ActivityItem key={activity.id} activity={activity} />
            ))}
          </ol>
          {timeline.hasNextPage && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                size="sm"
                disabled={timeline.isFetchingNextPage}
                onClick={() => void timeline.fetchNextPage()}
              >
                {timeline.isFetchingNextPage ? 'Loading…' : 'Load more'}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
