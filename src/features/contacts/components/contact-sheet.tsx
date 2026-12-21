import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronDown, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useForm, type FieldPath } from 'react-hook-form';
import { toast } from 'sonner';

import { UserChip } from '@/components/data/user-chip';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { InlineAlert } from '@/components/feedback/inline-alert';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAccess, useUserLookup } from '@/features/auth';
import { useCompanyLookup } from '@/features/companies';
import { ContactCallsPanel, ContactFilesPanel, useContactRecordCounts } from '@/features/extras';
import { ContactQuotesPanel, useQuotes } from '@/features/quotes';
import { ContactTasksPanel, useTasks } from '@/features/tasks';
import type { RecordSheetState } from '@/hooks/use-record-sheet-state';
import { mailtoHref, telHref } from '@/lib/contact-links';
import { formatDateTime } from '@/lib/format';
import { applyProblem, errorMessage } from '@/services';

import { contactToFormValues, formValuesToDto, formValuesToLead } from '../api/form-mapping';
import { leadErrorMessage } from '../api/lead-intake';
import { temperatureLabel } from '../constants';
import {
  useContact,
  useCreateLead,
  useDeleteContacts,
  useRescoreContact,
  useUpdateContact,
  type CreateLeadResult,
} from '../hooks/use-contacts';
import {
  useContactFields,
  useContactFieldValues,
  useSaveContactFieldValues,
} from '../hooks/use-contact-fields';
import { useContactMoney } from '../hooks/use-contact-money';
import { useLeadEnquiries } from '../hooks/use-enquiries';
import { contactFormSchema } from '../schemas';
import type { Contact, ContactFormOutput, ContactFormValues } from '../types';

import { OptedOutBadge, TemperatureBadge } from './contact-badges';
import { ContactForm } from './contact-form';
import { ContactInvoicesPanel } from './contact-invoices-panel';
import { ContactLeadsPanel } from './contact-leads-panel';
import { ContactReachButtons } from './contact-reach-buttons';
import { ContactPaymentsPanel } from './contact-payments-panel';
import { ContactTimeline } from './contact-timeline';

export type ContactSheetState = RecordSheetState;

interface ContactSheetProps {
  state: ContactSheetState;
  onStateChange: (state: ContactSheetState) => void;
}

const FORM_ID = 'contact-form';

/** API field → form field, for problem+json field errors. */
const FIELD_MAP: Record<string, FieldPath<ContactFormValues>> = {
  first_name: 'firstName',
  last_name: 'lastName',
  email: 'email',
  mobile: 'mobile',
  alternate_mobile: 'alternateMobile',
  company_id: 'companyId',
  lead_status_id: 'leadStatusId',
  lead_owner_id: 'leadOwnerId',
  destination: 'destination',
  source: 'source',
  notes: 'notes',
};

/** One label/value pair in the header's contact summary; empty values show a dash. */
function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm">
        {children === '' || children === null || children === undefined ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          children
        )}
      </dd>
    </div>
  );
}

/** The contact's details, quick actions, notes and custom fields, shown in the sheet header. */
function ContactSummary({ contact, canEdit }: { contact: Contact; canEdit: boolean }) {
  const users = useUserLookup();
  const companies = useCompanyLookup();
  const rescore = useRescoreContact();
  const { data: customFields = [] } = useContactFields();
  const { data: fieldValues } = useContactFieldValues();
  const [showMore, setShowMore] = useState(false);
  const values = fieldValues?.[contact.id] ?? {};
  const hasMore = Boolean(contact.notes) || customFields.length > 0;
  return (
    <div className="space-y-3 text-left">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
        <Detail label="Email">
          {contact.email && (
            <a href={mailtoHref(contact.email)} className="hover:underline" title={contact.email}>
              {contact.email}
            </a>
          )}
        </Detail>
        <Detail label="Mobile">
          {contact.mobile && (
            <a href={telHref(contact.mobile)} className="hover:underline">
              {contact.mobile}
            </a>
          )}
        </Detail>
        <Detail label="Alternate">{contact.alternateMobile}</Detail>
        <Detail label="Lead owner">
          <UserChip name={contact.leadOwnerId ? users.get(contact.leadOwnerId)?.name : undefined} />
        </Detail>
        <Detail label="Source">{contact.source}</Detail>
        <Detail label="Destination">{contact.destination}</Detail>
        <Detail label="Company">
          {contact.companyId === null
            ? ''
            : (companies.get(String(contact.companyId))?.name ?? `#${String(contact.companyId)}`)}
        </Detail>
        <Detail label="Marketing">
          {contact.optedOutAt ? `Opted out ${formatDateTime(contact.optedOutAt)}` : 'Subscribed'}
        </Detail>
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        <ContactReachButtons
          name={contact.fullName}
          mobile={contact.mobile}
          email={contact.email}
        />
        {canEdit && (
          <Button
            variant="outline"
            size="sm"
            disabled={rescore.isPending}
            onClick={() => {
              rescore.mutate(contact.id, {
                onSuccess: ({ lead }) => {
                  toast.success(
                    `Re-scored: ${String(lead.score)} (${temperatureLabel(lead.temperature)}).`,
                  );
                },
                onError: (error) => {
                  toast.error(errorMessage(error, 'Couldn’t re-score this contact.'));
                },
              });
            }}
          >
            <RefreshCw aria-hidden className={rescore.isPending ? 'animate-spin' : undefined} />
            Re-score
          </Button>
        )}
        {hasMore && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto text-muted-foreground"
            aria-expanded={showMore}
            onClick={() => {
              setShowMore((open) => !open);
            }}
          >
            {showMore ? 'Hide' : 'More'} details
            <ChevronDown
              aria-hidden
              className={showMore ? 'rotate-180 transition-transform' : 'transition-transform'}
            />
          </Button>
        )}
      </div>
      {showMore && (
        <div className="max-h-48 space-y-3 overflow-y-auto">
          {contact.notes && (
            <section className="space-y-1">
              <h3 className="text-xs text-muted-foreground">Notes</h3>
              <p className="rounded-lg bg-muted/50 p-2.5 text-sm whitespace-pre-wrap">
                {contact.notes}
              </p>
            </section>
          )}
          {customFields.length > 0 && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
              {customFields.map((field) => {
                const value = values[field.id];
                return (
                  <Detail key={field.id} label={field.label}>
                    {typeof value === 'boolean' ? (value ? 'Yes' : 'No') : value}
                  </Detail>
                );
              })}
            </dl>
          )}
        </div>
      )}
    </div>
  );
}

function toastLeadResult({ lead, contact, followUpError }: CreateLeadResult) {
  const scoreLine = `Score ${String(lead.score)} · ${temperatureLabel(lead.temperature)}`;
  if (lead.created)
    toast.success(`${contact.fullName} added to contacts.`, { description: scoreLine });
  else
    toast.info(`Merged with existing contact ${contact.fullName}.`, {
      description: `${scoreLine}. Owner, status, company and alternate mobile weren’t changed.`,
    });
  if (followUpError)
    toast.warning('The lead was saved, but some fields couldn’t be updated.', {
      description: errorMessage(followUpError),
    });
}

function TabCount({ value }: { value: number | undefined }) {
  if (!value) return null;
  return (
    <span className="rounded-full bg-muted px-1.5 text-[0.7rem] leading-4 font-medium text-muted-foreground tabular-nums">
      {value}
    </span>
  );
}

/** The contact's leads, quotes, money, tasks, activity timeline, files and calls. */
function ContactViewTabs({ contact, canEdit }: { contact: Contact; canEdit: boolean }) {
  const counts = useContactRecordCounts(contact);
  const { data: enquiries } = useLeadEnquiries();
  const { data: quotes } = useQuotes();
  const { data: tasks } = useTasks();
  const money = useContactMoney(contact.id);
  const leadCount = enquiries?.filter((enquiry) => enquiry.contactId === contact.id).length;
  const quoteCount = quotes?.filter((quote) => quote.contactId === contact.id).length;
  const openTaskCount = tasks?.filter(
    (task) => task.contactId === contact.id && task.status === 'open' && task.type !== 'follow_up',
  ).length;
  const paymentCount = money.payments.length + money.advances.length;
  return (
    <Tabs defaultValue="leads" className="gap-4">
      <TabsList className="max-w-full flex-wrap">
        <TabsTrigger value="leads" className="gap-1.5">
          Leads
          <TabCount value={leadCount} />
        </TabsTrigger>
        <TabsTrigger value="quotes" className="gap-1.5">
          Quotes
          <TabCount value={quoteCount} />
        </TabsTrigger>
        <TabsTrigger value="invoices" className="gap-1.5">
          Invoices
          <TabCount value={money.invoices.length} />
        </TabsTrigger>
        <TabsTrigger value="payments" className="gap-1.5">
          Payments
          <TabCount value={paymentCount} />
        </TabsTrigger>
        <TabsTrigger value="tasks" className="gap-1.5">
          Tasks
          <TabCount value={openTaskCount} />
        </TabsTrigger>
        <TabsTrigger value="activity">Activity</TabsTrigger>
        <TabsTrigger value="files" className="gap-1.5">
          Files
          <TabCount value={counts.files} />
        </TabsTrigger>
        <TabsTrigger value="calls" className="gap-1.5">
          Calls
          <TabCount value={counts.calls} />
        </TabsTrigger>
      </TabsList>
      <TabsContent value="leads">
        <ContactLeadsPanel contactId={contact.id} canEdit={canEdit} />
      </TabsContent>
      <TabsContent value="quotes">
        <ContactQuotesPanel contactId={contact.id} canEdit={canEdit} />
      </TabsContent>
      <TabsContent value="invoices">
        <ContactInvoicesPanel contactId={contact.id} />
      </TabsContent>
      <TabsContent value="payments">
        <ContactPaymentsPanel contactId={contact.id} />
      </TabsContent>
      <TabsContent value="tasks">
        <ContactTasksPanel contactId={contact.id} canEdit={canEdit} mode="tasks" />
      </TabsContent>
      <TabsContent value="activity">
        <ContactTimeline contactId={contact.id} canEdit={canEdit} />
      </TabsContent>
      <TabsContent value="files">
        <ContactFilesPanel contact={contact} canEdit={canEdit} />
      </TabsContent>
      <TabsContent value="calls">
        <ContactCallsPanel contact={contact} canEdit={canEdit} />
      </TabsContent>
    </Tabs>
  );
}

export function ContactSheet({ state, onStateChange }: ContactSheetProps) {
  const access = useAccess();
  const canCreate = access.can('contacts', 'create');
  const canEdit = access.can('contacts', 'edit');
  const canDelete = access.can('contacts', 'delete');
  // Picking an owner other than yourself needs org-wide create (new) or edit (existing) access.
  const canReassign =
    state.mode === 'create'
      ? access.canAll('contacts', 'create')
      : access.canAll('contacts', 'edit');
  const contactId = state.mode === 'view' || state.mode === 'edit' ? state.id : null;
  const contactQuery = useContact(contactId);
  const contact = contactQuery.data;
  const createLead = useCreateLead();
  const updateContact = useUpdateContact();
  const deleteContacts = useDeleteContacts();
  const { data: fieldValues } = useContactFieldValues();
  const saveFieldValues = useSaveContactFieldValues();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const form = useForm<ContactFormValues, unknown, ContactFormOutput>({
    resolver: zodResolver(contactFormSchema),
    defaultValues: contactToFormValues(),
  });

  const isEditing = (state.mode === 'edit' && canEdit) || (state.mode === 'create' && canCreate);
  const showViewActions = !isEditing && state.mode !== 'create' && (canEdit || canDelete);

  // Load the record into the form whenever the sheet switches to editing/creating.
  useEffect(() => {
    if (state.mode === 'create') form.reset(contactToFormValues());
    if (state.mode === 'edit' && contact)
      form.reset(contactToFormValues(contact, fieldValues?.[contact.id]));
  }, [state.mode, contact, fieldValues, form]);

  const close = () => {
    onStateChange({ mode: 'closed' });
  };

  const mutation = state.mode === 'create' ? createLead : updateContact;
  const mutationError =
    leadErrorMessage(mutation.error) ?? errorMessage(mutation.error, 'Couldn’t save the contact.');

  const onError = (error: Error) => {
    applyProblem(
      error,
      (field, fieldError) => {
        form.setError(field as FieldPath<ContactFormValues>, fieldError);
      },
      FIELD_MAP,
    );
  };

  /** Custom fields aren't part of the contact API: save them separately after the contact. */
  const saveCustomFields = (contactId: string, values: ContactFormOutput) => {
    const filled = Object.fromEntries(
      Object.entries(values.customFields).filter(([, value]) => value !== ''),
    );
    const previous = fieldValues?.[contactId] ?? {};
    // A merged lead keeps its saved values unless the form filled them in.
    const merged = state.mode === 'create' ? { ...previous, ...filled } : filled;
    if (Object.keys(merged).length === 0 && Object.keys(previous).length === 0) return;
    saveFieldValues.mutate(
      { contactId, values: merged },
      {
        onError: (error) => {
          toast.warning('The contact was saved, but its custom fields couldn’t be.', {
            description: errorMessage(error),
          });
        },
      },
    );
  };

  /** Shows why the form didn't save, even when the field at fault isn't on screen. */
  const onInvalid = (errors: Record<string, unknown>) => {
    const first = Object.values(errors).find(
      (entry): entry is { message?: unknown } => typeof entry === 'object' && entry !== null,
    );
    const message =
      typeof first?.message === 'string' && first.message
        ? first.message
        : 'Some fields need attention.';
    toast.error('Couldn’t save the contact.', { description: message });
  };

  const onSubmit = form.handleSubmit((values) => {
    if (state.mode === 'create') {
      createLead.mutate(formValuesToLead(values), {
        onSuccess: (result) => {
          toastLeadResult(result);
          saveCustomFields(result.contact.id, values);
          onStateChange({ mode: 'view', id: result.contact.id });
        },
        onError,
      });
    } else if (state.mode === 'edit') {
      const body = formValuesToDto(values);
      // Lead details are edited on each lead, not here: leave them untouched.
      delete body.lead_status_id;
      delete body.lead_owner_id;
      delete body.source;
      delete body.destination;
      updateContact.mutate(
        { id: state.id, body },
        {
          onSuccess: (updated) => {
            saveCustomFields(updated.id, values);
            toast.success('Contact updated.');
            onStateChange({ mode: 'view', id: updated.id });
          },
          onError,
        },
      );
    }
  }, onInvalid);

  const handleDelete = () => {
    if (!contactId) return;
    deleteContacts.mutate([contactId], {
      onSuccess: ({ failed }) => {
        setConfirmDelete(false);
        if (failed.length) {
          toast.error('Couldn’t delete this contact. Please try again.');
          return;
        }
        toast.success('Contact deleted.');
        close();
      },
    });
  };

  const title =
    state.mode === 'create'
      ? 'New contact'
      : (contact?.fullName ?? (contactQuery.isPending ? 'Loading…' : 'Contact'));

  return (
    <>
      <Dialog
        open={state.mode !== 'closed'}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent className="flex h-[min(88vh,820px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          <DialogHeader className="border-b px-6 py-5 pr-12">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="text-lg">{title}</DialogTitle>
              {contact && !isEditing && (
                <>
                  {contact.temperature && <TemperatureBadge contact={contact} />}
                  <OptedOutBadge optedOutAt={contact.optedOutAt} />
                </>
              )}
            </div>
            <DialogDescription>
              {state.mode === 'create'
                ? 'Add a lead. It’s scored, routed and merged with any contact that has the same email or mobile.'
                : isEditing
                  ? 'Update the contact’s details.'
                  : contact
                    ? `Added ${formatDateTime(contact.createdAt)} · Updated ${formatDateTime(contact.updatedAt)}`
                    : ' '}
            </DialogDescription>
            {contact && !isEditing && state.mode !== 'create' && (
              <div className="pt-3">
                <ContactSummary key={contact.id} contact={contact} canEdit={canEdit} />
              </div>
            )}
          </DialogHeader>

          <ScrollArea className="min-h-0 flex-1">
            <div className="p-6">
              {state.mode === 'create' && !canCreate ? (
                <InlineAlert>You don’t have permission to add contacts.</InlineAlert>
              ) : contactQuery.isError && state.mode !== 'create' ? (
                <InlineAlert>
                  {errorMessage(contactQuery.error, 'Couldn’t load this contact.')}
                </InlineAlert>
              ) : isEditing ? (
                <form
                  id={FORM_ID}
                  onSubmit={(event) => void onSubmit(event)}
                  noValidate
                  className="space-y-6"
                >
                  {mutation.isError && <InlineAlert>{mutationError}</InlineAlert>}
                  <ContactForm
                    control={form.control}
                    canReassign={canReassign}
                    isCreate={state.mode === 'create'}
                  />
                </form>
              ) : contact ? (
                // Keyed so each newly opened contact starts on Leads.
                <ContactViewTabs key={contact.id} contact={contact} canEdit={canEdit} />
              ) : (
                <div className="space-y-3">
                  {Array.from({ length: 6 }, (_, index) => (
                    <Skeleton key={index} className="h-6" />
                  ))}
                </div>
              )}
            </div>
          </ScrollArea>

          {(isEditing || showViewActions) && (
            <>
              <DialogFooter className="m-0 flex-row justify-between gap-2 rounded-b-xl px-6 py-4 sm:justify-between">
                {isEditing ? (
                  <>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        if (state.mode === 'edit') onStateChange({ mode: 'view', id: state.id });
                        else close();
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" form={FORM_ID} disabled={mutation.isPending}>
                      {mutation.isPending
                        ? 'Saving…'
                        : state.mode === 'create'
                          ? 'Create contact'
                          : 'Save changes'}
                    </Button>
                  </>
                ) : (
                  <>
                    {canDelete ? (
                      <Button
                        variant="ghost"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        disabled={!contact}
                        onClick={() => {
                          setConfirmDelete(true);
                        }}
                      >
                        <Trash2 aria-hidden />
                        Delete
                      </Button>
                    ) : (
                      <span />
                    )}
                    {canEdit && (
                      <Button
                        disabled={!contact}
                        onClick={() => {
                          if (contactId) onStateChange({ mode: 'edit', id: contactId });
                        }}
                      >
                        <Pencil aria-hidden />
                        Edit
                      </Button>
                    )}
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this contact?"
        description={`${contact?.fullName ?? 'This contact'} will be permanently removed. This can’t be undone.`}
        confirmLabel="Delete"
        destructive
        pending={deleteContacts.isPending}
        onConfirm={handleDelete}
      />
    </>
  );
}
