import {
  ChevronDown,
  Download,
  Plus,
  Settings2,
  Trash2,
  Upload,
  UserRoundPlus,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { DataTable, DataTableFacetedFilter, type FacetOption } from '@/components/data/data-table';
import { DatePresetSelect } from '@/components/data/date-preset-select';
import { PageHeader } from '@/components/data/page-header';
import { SearchInput } from '@/components/data/search-input';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { EmptyState } from '@/components/feedback/empty-state';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAccess, useSessionUser, useUserLookup, useUsers } from '@/features/auth';
import { useCompanyLookup } from '@/features/companies';
import { useRecordSheetState } from '@/hooks/use-record-sheet-state';
import { downloadCsv, toCsv, type CsvColumn } from '@/lib/csv';
import { isWithinPreset, type DatePreset } from '@/lib/date-range';
import { formatDateTime } from '@/lib/format';
import { paths } from '@/routes/paths';

import { getContactColumns } from '../components/contact-columns';
import { ContactFieldsDialog } from '../components/contact-fields-dialog';
import { ContactSheet } from '../components/contact-sheet';
import { ENQUIRY_STATUSES, enquiryStatusLabel, LEAD_SOURCES, TEMPERATURES } from '../constants';
import { useContactFields, useContactFieldValues } from '../hooks/use-contact-fields';
import { useBulkUpdateContacts, useContacts, useDeleteContacts } from '../hooks/use-contacts';
import { useLeadEnquiries, useUpdateEnquiry } from '../hooks/use-enquiries';
import type { Contact, Enquiry, EnquiryStatus } from '../types';

const statusFacets: FacetOption[] = ENQUIRY_STATUSES.map((status) => ({
  value: status.value,
  label: status.label,
}));
const temperatureFacets: FacetOption[] = TEMPERATURES.map((temperature) => ({
  value: temperature.id,
  label: temperature.label,
}));
const sourceFacets: FacetOption[] = LEAD_SOURCES.map((source) => ({
  value: source,
  label: source,
}));

type Scope = 'all' | 'mine';

export default function ContactsPage({ createOnMount = false }: { createOnMount?: boolean }) {
  const navigate = useNavigate();
  const sessionUser = useSessionUser();
  const access = useAccess();
  const canCreate = access.can('contacts', 'create');
  const canEdit = access.can('contacts', 'edit');
  const canDelete = access.can('contacts', 'delete');
  const canReassign = access.canAll('contacts', 'edit');
  const { data: contacts = [], isPending, error, refetch } = useContacts();
  const { data: userList = [] } = useUsers();
  const users = useUserLookup();
  const companies = useCompanyLookup();
  const bulkUpdate = useBulkUpdateContacts();
  const deleteContacts = useDeleteContacts();
  const { data: customFields = [] } = useContactFields();
  const { data: fieldValues = {} } = useContactFieldValues();
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const { data: enquiries } = useLeadEnquiries();
  const updateEnquiry = useUpdateEnquiry();
  const [settingStatus, setSettingStatus] = useState(false);

  /** Each contact's newest lead: its status is the one the list shows. */
  const latestLeads = useMemo(() => {
    const map = new Map<string, Enquiry>();
    for (const enquiry of enquiries ?? []) {
      const current = map.get(enquiry.contactId);
      if (!current || enquiry.seq > current.seq) map.set(enquiry.contactId, enquiry);
    }
    return map;
  }, [enquiries]);

  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all_time');
  const [pendingDelete, setPendingDelete] = useState<Contact[] | null>(null);

  const [sheetState, setSheetState] = useRecordSheetState({
    param: 'contact',
    // Without contacts.create, /contacts/new just shows the list.
    createOnMount: createOnMount && canCreate,
    listPath: paths.contacts,
  });

  const myId = sessionUser?.id === undefined ? null : String(sessionUser.id);
  const scoped = useMemo(
    () =>
      contacts.filter(
        (contact) =>
          (scope === 'all' ||
            (latestLeads.get(contact.id)?.ownerId ?? contact.leadOwnerId) === myId) &&
          isWithinPreset(contact.createdAt, datePreset),
      ),
    [contacts, scope, myId, datePreset, latestLeads],
  );

  const columns = useMemo(
    () =>
      getContactColumns({
        users,
        companies,
        customFields,
        fieldValues,
        latestLeads,
        onView: (contact) => {
          setSheetState({ mode: 'view', id: contact.id });
        },
        onEdit: (contact) => {
          setSheetState({ mode: 'edit', id: contact.id });
        },
        onDelete: (contact) => {
          setPendingDelete([contact]);
        },
        canEdit,
        canDelete,
      }),
    [users, companies, customFields, fieldValues, latestLeads, setSheetState, canEdit, canDelete],
  );

  const ownerFacets: FacetOption[] = userList.map((user) => ({ value: user.id, label: user.name }));

  const exportContacts = (rows: Contact[], filename: string) => {
    const csvColumns: CsvColumn<Contact>[] = [
      { header: 'First name', value: (c) => c.firstName },
      { header: 'Last name', value: (c) => c.lastName },
      { header: 'Email', value: (c) => c.email },
      { header: 'Mobile', value: (c) => c.mobile },
      { header: 'Alternate mobile', value: (c) => c.alternateMobile },
      {
        header: 'Lead status',
        value: (c) => {
          const lead = latestLeads.get(c.id);
          return lead ? enquiryStatusLabel(lead.status) : '';
        },
      },
      { header: 'Temperature', value: (c) => c.temperature ?? '' },
      { header: 'Score', value: (c) => (c.score === null ? '' : String(c.score)) },
      { header: 'Opted out', value: (c) => (c.optedOutAt ? formatDateTime(c.optedOutAt) : '') },
      {
        header: 'Lead owner',
        value: (c) => {
          const ownerId = latestLeads.get(c.id)?.ownerId ?? c.leadOwnerId;
          return ownerId ? users.get(ownerId)?.name : '';
        },
      },
      { header: 'Source', value: (c) => c.source },
      { header: 'Destination', value: (c) => c.destination },
      {
        header: 'Company',
        value: (c) => (c.companyId === null ? '' : companies.get(String(c.companyId))?.name),
      },
      ...customFields.map<CsvColumn<Contact>>((field) => ({
        header: field.label,
        value: (c) => {
          const value = fieldValues[c.id]?.[field.id];
          return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : (value ?? '');
        },
      })),
      { header: 'Notes', value: (c) => c.notes },
      { header: 'Created', value: (c) => formatDateTime(c.createdAt) },
    ];
    downloadCsv(filename, toCsv(rows, csvColumns));
    toast.success(`Exported ${String(rows.length)} contacts.`);
  };

  const reportBatch = (
    verb: string,
    { succeeded, failed }: { succeeded: string[]; failed: string[] },
  ) => {
    if (failed.length === 0) toast.success(`${verb} ${String(succeeded.length)} contacts.`);
    else
      toast.warning(
        `${verb} ${String(succeeded.length)} contacts; ${String(failed.length)} failed. Please retry.`,
      );
  };

  const updateMany = (
    rows: Contact[],
    body: Parameters<typeof bulkUpdate.mutate>[0]['body'],
    verb: string,
    done: () => void,
  ) => {
    bulkUpdate.mutate(
      { ids: rows.map((row) => row.id), body },
      {
        onSuccess: (result) => {
          reportBatch(verb, result);
          done();
        },
      },
    );
  };

  /** Sets the status of each selected contact's newest lead. */
  const setLatestLeadStatus = (rows: Contact[], status: EnquiryStatus, done: () => void) => {
    const leads = rows
      .map((row) => latestLeads.get(row.id))
      .filter((lead): lead is Enquiry => lead !== undefined && lead.status !== status);
    setSettingStatus(true);
    void Promise.allSettled(
      leads.map((enquiry) => updateEnquiry.mutateAsync({ enquiry, patch: { status } })),
    ).then((results) => {
      setSettingStatus(false);
      const failed = results.filter((result) => result.status === 'rejected').length;
      if (failed === 0)
        toast.success(`${String(rows.length)} contacts now ${enquiryStatusLabel(status)}.`);
      else
        toast.warning(
          `Updated ${String(leads.length - failed)} leads; ${String(failed)} failed. Please retry.`,
        );
      done();
    });
  };

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Contacts"
        description="Everyone you’re talking to: leads, customers and partners."
        actions={
          <>
            {canEdit && (
              <Button
                variant="outline"
                onClick={() => {
                  setFieldsOpen(true);
                }}
              >
                <Settings2 aria-hidden />
                Customize fields
              </Button>
            )}
            {canCreate && (
              <Button variant="outline" asChild>
                <Link to={`${paths.import}?target=contacts`}>
                  <Upload aria-hidden />
                  Import
                </Link>
              </Button>
            )}
            <Button
              variant="outline"
              disabled={scoped.length === 0}
              onClick={() => {
                exportContacts(scoped, 'contacts');
              }}
            >
              <Download aria-hidden />
              Export
            </Button>
            {canCreate && (
              <Button
                onClick={() => {
                  void navigate(paths.contactsNew);
                }}
              >
                <Plus aria-hidden />
                New contact
              </Button>
            )}
          </>
        }
      />

      <Tabs
        value={scope}
        onValueChange={(value) => {
          setScope(value === 'mine' ? 'mine' : 'all');
        }}
      >
        <TabsList>
          <TabsTrigger value="all">
            <Users aria-hidden />
            All contacts
          </TabsTrigger>
          <TabsTrigger value="mine" disabled={!myId}>
            <UserRoundPlus aria-hidden />
            Assigned to me
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <DataTable
        label="Contacts"
        storageKey="contacts"
        columns={columns}
        data={scoped}
        getRowId={(contact) => contact.id}
        globalFilter={search}
        isLoading={isPending}
        error={error}
        onRetry={() => void refetch()}
        initialSorting={[{ id: 'createdAt', desc: true }]}
        defaultHidden={['email', 'alternateMobile', 'company', 'notes', 'updatedAt']}
        onRowClick={(contact) => {
          setSheetState({ mode: 'view', id: contact.id });
        }}
        toolbar={(table) => (
          <>
            <SearchInput value={search} onValueChange={setSearch} placeholder="Search contacts…" />
            <DatePresetSelect
              value={datePreset}
              onValueChange={setDatePreset}
              label="Created date"
            />
            <DataTableFacetedFilter
              column={table.getColumn('status')}
              title="Status"
              options={statusFacets}
            />
            <DataTableFacetedFilter
              column={table.getColumn('temperature')}
              title="Temperature"
              options={temperatureFacets}
            />
            <DataTableFacetedFilter
              column={table.getColumn('owner')}
              title="Owner"
              options={ownerFacets}
            />
            <DataTableFacetedFilter
              column={table.getColumn('source')}
              title="Source"
              options={sourceFacets}
            />
          </>
        )}
        bulkActions={(rows, clear) => (
          <>
            {canEdit && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" disabled={settingStatus}>
                    Set lead status
                    <ChevronDown aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {ENQUIRY_STATUSES.map((status) => (
                    <DropdownMenuItem
                      key={status.value}
                      onSelect={() => {
                        setLatestLeadStatus(rows, status.value, clear);
                      }}
                    >
                      {status.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {canReassign && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" disabled={bulkUpdate.isPending}>
                    Assign owner
                    <ChevronDown aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {userList.map((user) => (
                    <DropdownMenuItem
                      key={user.id}
                      onSelect={() => {
                        updateMany(rows, { lead_owner_id: Number(user.id) }, 'Reassigned', clear);
                        // The list shows the newest lead's owner: move those leads too.
                        for (const row of rows) {
                          const lead = latestLeads.get(row.id);
                          if (lead && lead.ownerId !== user.id)
                            updateEnquiry.mutate({
                              enquiry: lead,
                              patch: { owner_id: Number(user.id) },
                            });
                        }
                      }}
                    >
                      {user.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                exportContacts(rows, 'contacts-selection');
              }}
            >
              <Download aria-hidden />
              Export
            </Button>
            {canDelete && (
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => {
                  setPendingDelete(rows);
                }}
              >
                <Trash2 aria-hidden />
                Delete
              </Button>
            )}
          </>
        )}
        emptyState={
          <EmptyState
            icon={Users}
            title="No contacts yet"
            description={
              canCreate
                ? 'Add your first contact or import a spreadsheet to get started.'
                : 'Contacts your team adds will show up here.'
            }
            className="border-none"
            actions={
              canCreate && (
                <>
                  <Button variant="outline" asChild>
                    <Link to={`${paths.import}?target=contacts`}>
                      <Upload aria-hidden />
                      Import
                    </Link>
                  </Button>
                  <Button
                    onClick={() => {
                      void navigate(paths.contactsNew);
                    }}
                  >
                    <Plus aria-hidden />
                    New contact
                  </Button>
                </>
              )
            }
          />
        }
      />

      <ContactSheet state={sheetState} onStateChange={setSheetState} />
      <ContactFieldsDialog open={fieldsOpen} onOpenChange={setFieldsOpen} />

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={
          pendingDelete?.length === 1
            ? `Delete ${pendingDelete[0]?.fullName ?? 'contact'}?`
            : `Delete ${String(pendingDelete?.length ?? 0)} contacts?`
        }
        description="Deleted contacts are permanently removed. This can’t be undone."
        confirmLabel="Delete"
        destructive
        pending={deleteContacts.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteContacts.mutate(
            pendingDelete.map((contact) => contact.id),
            {
              onSuccess: (result) => {
                reportBatch('Deleted', result);
                setPendingDelete(null);
              },
            },
          );
        }}
      />
    </div>
  );
}
