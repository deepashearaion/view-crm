import {
  ChevronDown,
  FileText,
  Flame,
  Inbox,
  Plus,
  Repeat,
  Sparkles,
  Thermometer,
  TriangleAlert,
} from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { DataTable, DataTableFacetedFilter, type FacetOption } from '@/components/data/data-table';
import { PageHeader } from '@/components/data/page-header';
import { SearchInput } from '@/components/data/search-input';
import { StatCard } from '@/components/data/stat-card';
import { EmptyState } from '@/components/feedback/empty-state';
import { WorkflowBadge } from '@/components/feedback/workflow-badge';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useAccess, useUserLookup, useUsers } from '@/features/auth';
import {
  ENQUIRY_STATUSES,
  TEMPERATURES,
  enquiryStatusLabel,
  useLeadEnquiries,
  useRescoreContact,
  useUpdateContact,
  useUpdateEnquiry,
  type EnquiryPatchDto,
  type EnquiryStatus,
} from '@/features/contacts';
import { DAY, useCrmSnapshot } from '@/features/hub';
import { newQuoteHref } from '@/features/quotes';
import { taskStatus } from '@/features/tasks';
import { formatCurrency, toIstDate } from '@/lib/format';
import { paths } from '@/routes/paths';
import { errorMessage } from '@/services';

import { CaptureLeadDialog } from '../components/capture-lead-dialog';
import { LeadDialog } from '../components/lead-dialog';
import { getLeadColumns, type LeadRow } from '../components/lead-columns';
import { LeadSourcesCard } from '../components/lead-sources-card';
import { LEAD_TABS, OPEN_LEAD_STATUSES, type LeadTab } from '../constants';

const contactHref = (row: Pick<LeadRow, 'contactId'>) =>
  `${paths.contacts}?contact=${encodeURIComponent(row.contactId)}`;

function inTab(row: LeadRow, tab: LeadTab): boolean {
  if (tab === 'all') return true;
  if (tab === 'open') return OPEN_LEAD_STATUSES.includes(row.status);
  return row.status === tab;
}

/** Open leads first, then hottest, then newest. */
function byPriority(a: LeadRow, b: LeadRow): number {
  const open = (row: LeadRow) => (OPEN_LEAD_STATUSES.includes(row.status) ? 1 : 0);
  return (
    open(b) - open(a) ||
    (b.contact.score ?? -1) - (a.contact.score ?? -1) ||
    b.createdAt.localeCompare(a.createdAt)
  );
}

const EMPTY_TITLES: Record<LeadTab, string> = {
  open: 'No open leads right now',
  new: 'No new leads',
  follow_up: 'Nothing to follow up',
  quoted: 'No leads waiting on a quote',
  won: 'No won leads yet',
  lost: 'No lost leads',
  all: 'No leads yet',
};

const temperatureLabel = (temperature: string) =>
  TEMPERATURES.find((entry) => entry.id === temperature)?.label ?? temperature;

export default function LeadsPage() {
  const navigate = useNavigate();
  const access = useAccess();
  // Leads belong to contacts: capturing one needs contacts.create, changing one contacts.edit.
  const canCreate = access.can('contacts', 'create');
  const canEdit = access.can('contacts', 'edit');
  // Handing leads to someone else needs org-wide edit access, as on the contact form.
  const canReassign = access.canAll('contacts', 'edit');
  const canViewSettings = access.can('settings', 'view');
  const { data: enquiries, contacts, isPending, error, refetch } = useLeadEnquiries();
  const { data: userList = [] } = useUsers();
  const users = useUserLookup();
  const { mutate: rescore } = useRescoreContact();
  const { mutate: updateEnquiry, isPending: updating } = useUpdateEnquiry();

  const [tab, setTab] = useState<LeadTab>('open');
  const [search, setSearch] = useState('');
  const [captureOpen, setCaptureOpen] = useState(false);
  // Leads waiting for a lost reason: one from a row menu, or many from the bulk bar.
  const [losing, setLosing] = useState<{ rows: LeadRow[]; done?: () => void } | null>(null);
  const [bulkPending, setBulkPending] = useState(false);
  const { mutateAsync: updateEnquiryAsync } = useUpdateEnquiry();
  const { mutate: updateContact } = useUpdateContact();
  const [lostReason, setLostReason] = useState('');
  // The open lead popup, in the URL (?lead=id) so it can be linked to.
  const [searchParams, setSearchParams] = useSearchParams();
  const openLeadId = searchParams.get('lead');
  const setOpenLead = useCallback(
    (id: string | null) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (id) next.set('lead', id);
          else next.delete('lead');
          return next;
        },
        { replace: !id },
      );
    },
    [setSearchParams],
  );

  /** Every lead with its contact, open and hottest first. */
  const rows: LeadRow[] = useMemo(() => {
    const byId = new Map((contacts ?? []).map((contact) => [contact.id, contact]));
    const result: LeadRow[] = [];
    for (const enquiry of enquiries ?? []) {
      const contact = byId.get(enquiry.contactId);
      if (contact) result.push({ ...enquiry, contact });
    }
    return result.sort(byPriority);
  }, [enquiries, contacts]);

  const counts = useMemo(() => {
    const today = toIstDate(new Date());
    const result = Object.fromEntries(LEAD_TABS.map((entry) => [entry.value, 0])) as Record<
      LeadTab,
      number
    >;
    let hot = 0;
    let warm = 0;
    let repeat = 0;
    let newToday = 0;
    for (const row of rows) {
      for (const { value } of LEAD_TABS) if (inTab(row, value)) result[value]++;
      const open = OPEN_LEAD_STATUSES.includes(row.status);
      if (open && row.contact.temperature === 'hot') hot++;
      if (open && row.contact.temperature === 'warm') warm++;
      if (open && row.seq > 1) repeat++;
      if (toIstDate(new Date(row.createdAt)) === today) newToday++;
    }
    return { tabs: result, hot, warm, repeat, newToday };
  }, [rows]);

  const visible = useMemo(() => rows.filter((row) => inTab(row, tab)), [rows, tab]);
  // A first lead's id changes once it is saved (c12 → 34): fall back to the contact's lead #1.
  const openLead =
    rows.find((row) => row.id === openLeadId) ??
    (openLeadId?.startsWith('c')
      ? rows.find((row) => row.contactId === openLeadId.slice(1) && row.seq === 1)
      : undefined) ??
    null;

  const statusFacets: FacetOption[] = ENQUIRY_STATUSES.map((entry) => ({
    value: entry.value,
    label: entry.label,
  }));
  const sourceFacets: FacetOption[] = useMemo(
    () =>
      [...new Set(rows.map((row) => row.source).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b))
        .map((source) => ({ value: source, label: source })),
    [rows],
  );
  const ownerFacets: FacetOption[] = userList.map((user) => ({ value: user.id, label: user.name }));

  const columns = useMemo(() => {
    const setStatus = (row: LeadRow, status: EnquiryStatus) => {
      if (status === 'lost') {
        setLostReason('');
        setLosing({ rows: [row] });
        return;
      }
      updateEnquiry(
        { enquiry: row, patch: { status } },
        {
          onSuccess: () => {
            toast.success(
              `${row.contact.fullName} · Lead #${String(row.seq)} is now ${enquiryStatusLabel(status)}.`,
            );
          },
          onError: (mutationError) => {
            toast.error(errorMessage(mutationError, 'Couldn’t change this lead.'));
          },
        },
      );
    };
    return getLeadColumns({
      users,
      canEdit,
      onOpenLead: (row) => {
        setOpenLead(row.id);
      },
      onOpen: (row) => {
        void navigate(contactHref(row));
      },
      onQuote: (row, kind) => {
        void navigate(newQuoteHref(kind, { contactId: row.contactId, enquiryId: row.id }));
      },
      onRescore: (row) => {
        rescore(row.contactId, {
          onSuccess: ({ lead }) => {
            toast.success(`Re-scored ${row.contact.fullName}.`, {
              description: `Score ${String(lead.score)} · ${temperatureLabel(lead.temperature)}`,
            });
          },
          onError: (mutationError) => {
            toast.error(errorMessage(mutationError, 'Couldn’t re-score this lead.'));
          },
        });
      },
      onSetStatus: setStatus,
    });
  }, [users, canEdit, navigate, rescore, updateEnquiry, setOpenLead]);

  const loadingStats = isPending && !error;

  // The design's "Leads we missed": hot new leads nobody has called, or follow-ups over a day late.
  const snapshot = useCrmSnapshot();
  const missed = useMemo(() => {
    const ids = new Set<string>();
    for (const row of rows) {
      if (
        row.status === 'new' &&
        row.contact.temperature === 'hot' &&
        !snapshot.calledContactIds.has(row.contactId)
      )
        ids.add(row.contactId);
    }
    for (const task of snapshot.tasks) {
      if (!task.contactId || !task.dueAt || taskStatus(task, snapshot.now) !== 'overdue') continue;
      if (snapshot.now - new Date(task.dueAt).getTime() > DAY) ids.add(task.contactId);
    }
    let value = 0;
    for (const id of ids) value += snapshot.quoteValueByContact.get(id) ?? 0;
    return { count: ids.size, value };
  }, [rows, snapshot]);

  /** Each contact's newest lead id: moving that lead's owner moves the contact too. */
  const newestLeadIds = useMemo(() => {
    const newest = new Map<string, LeadRow>();
    for (const row of rows) {
      const current = newest.get(row.contactId);
      if (!current || row.seq > current.seq) newest.set(row.contactId, row);
    }
    return new Set([...newest.values()].map((row) => row.id));
  }, [rows]);

  /** Patches every selected lead, then reports how many changed and how many failed. */
  const runBulk = async (
    targets: LeadRow[],
    patch: EnquiryPatchDto,
    verb: string,
    onSucceeded?: (row: LeadRow) => void,
  ) => {
    setBulkPending(true);
    const results = await Promise.allSettled(
      targets.map((row) => updateEnquiryAsync({ enquiry: row, patch }).then(() => row)),
    );
    setBulkPending(false);
    let failed = 0;
    for (const result of results) {
      if (result.status === 'fulfilled') onSucceeded?.(result.value);
      else failed++;
    }
    const done = targets.length - failed;
    const noun = (count: number) => `${String(count)} lead${count === 1 ? '' : 's'}`;
    if (failed === 0) toast.success(`${verb} ${noun(done)}.`);
    else toast.warning(`${verb} ${noun(done)}; ${String(failed)} failed. Please retry.`);
    return failed === 0;
  };

  const bulkSetStatus = (selected: LeadRow[], status: EnquiryStatus, clear: () => void) => {
    const targets = selected.filter((row) => row.status !== status);
    if (targets.length === 0) {
      toast.info(`Those leads are already ${enquiryStatusLabel(status)}.`);
      return;
    }
    if (status === 'lost') {
      setLostReason('');
      setLosing({ rows: targets, done: clear });
      return;
    }
    void runBulk(targets, { status }, `Moved to ${enquiryStatusLabel(status)}:`).then(clear);
  };

  const bulkAssign = (selected: LeadRow[], ownerId: string | null, clear: () => void) => {
    const targets = selected.filter((row) => row.ownerId !== ownerId);
    const name = ownerId ? (users.get(ownerId)?.name ?? 'them') : null;
    if (targets.length === 0) {
      toast.info(name ? `Those leads are already with ${name}.` : 'Those leads are unassigned.');
      return;
    }
    void runBulk(
      targets,
      { owner_id: ownerId === null ? null : Number(ownerId) },
      name ? `Assigned to ${name}:` : 'Unassigned',
      (row) => {
        // The contact API keeps its owner when sent nothing: only send a real owner.
        if (ownerId !== null && newestLeadIds.has(row.id))
          updateContact({ id: row.contactId, body: { lead_owner_id: Number(ownerId) } });
      },
    ).then(clear);
  };

  const confirmLost = () => {
    if (!losing) return;
    const { rows: targets, done } = losing;
    const patch: EnquiryPatchDto = { status: 'lost', lost_reason: lostReason.trim() };
    const single = targets.length === 1 ? targets[0] : undefined;
    if (single) {
      updateEnquiry(
        { enquiry: single, patch },
        {
          onSuccess: () => {
            toast.success(
              `${single.contact.fullName} · Lead #${String(single.seq)} marked as lost.`,
            );
            setLosing(null);
            done?.();
          },
          onError: (mutationError) => {
            toast.error(errorMessage(mutationError, 'Couldn’t change this lead.'));
          },
        },
      );
      return;
    }
    void runBulk(targets, patch, 'Marked as lost:').then(() => {
      setLosing(null);
      done?.();
    });
  };

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Leads"
        badges={<WorkflowBadge kind="ai" />}
        description="Every enquiry, newest and hottest first. A contact’s first enquiry is Lead #1; when they ask again it becomes Lead #2 on the same contact, and so on."
      />

      {!snapshot.loading && missed.count > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <p>
            <span className="font-medium">Leads we missed: {missed.count}.</span>{' '}
            {missed.value > 0 &&
              `About ${formatCurrency(missed.value)} of open quotes sit with these people. `}
            Hot new leads nobody has called yet, or a follow-up more than a day late.
          </p>
        </div>
      )}

      <section
        aria-label="Lead summary"
        className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5"
      >
        <StatCard label="Hot, open" icon={Flame} value={counts.hot} loading={loadingStats} />
        <StatCard
          label="Warm, open"
          icon={Thermometer}
          value={counts.warm}
          loading={loadingStats}
        />
        <StatCard
          label="Quoted"
          icon={FileText}
          value={counts.tabs.quoted}
          hint="Waiting on the customer"
          loading={loadingStats}
        />
        <StatCard
          label="Asked again"
          icon={Repeat}
          value={counts.repeat}
          hint="Open Lead #2 or later"
          loading={loadingStats}
        />
        <StatCard
          label="New today"
          icon={Sparkles}
          value={counts.newToday}
          loading={loadingStats}
          className="col-span-2 md:col-span-1"
        />
      </section>

      <Tabs
        value={tab}
        onValueChange={(value) => {
          setTab(value as LeadTab);
        }}
      >
        <TabsList className="flex-wrap">
          {LEAD_TABS.map((entry) => (
            <TabsTrigger key={entry.value} value={entry.value} className="gap-2">
              {entry.label}
              <Badge
                variant={entry.value === 'new' && counts.tabs.new > 0 ? 'hot' : 'secondary'}
                className="h-4.5 min-w-5 px-1.5 tabular-nums"
              >
                {counts.tabs[entry.value]}
              </Badge>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <DataTable
        label="Leads"
        storageKey="lead-enquiries"
        columns={columns}
        data={visible}
        getRowId={(row) => row.id}
        globalFilter={search}
        isLoading={isPending}
        error={error}
        onRetry={refetch}
        onRowClick={(row) => {
          setOpenLead(row.id);
        }}
        bulkActions={
          canEdit
            ? (selected, clear) => (
                <>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" disabled={bulkPending}>
                        Set status
                        <ChevronDown aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      {ENQUIRY_STATUSES.map((status) => (
                        <DropdownMenuItem
                          key={status.value}
                          onSelect={() => {
                            bulkSetStatus(selected, status.value, clear);
                          }}
                        >
                          <Badge variant={status.variant}>{status.label}</Badge>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {canReassign && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="sm" disabled={bulkPending}>
                          Assign owner
                          <ChevronDown aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        {userList.map((user) => (
                          <DropdownMenuItem
                            key={user.id}
                            onSelect={() => {
                              bulkAssign(selected, user.id, clear);
                            }}
                          >
                            {user.name}
                          </DropdownMenuItem>
                        ))}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onSelect={() => {
                            bulkAssign(selected, null, clear);
                          }}
                        >
                          Unassign
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </>
              )
            : undefined
        }
        toolbar={(table) => (
          <>
            <SearchInput value={search} onValueChange={setSearch} placeholder="Search leads…" />
            {(tab === 'all' || tab === 'open') && (
              <DataTableFacetedFilter
                column={table.getColumn('status')}
                title="Status"
                options={
                  tab === 'open'
                    ? statusFacets.filter((facet) =>
                        OPEN_LEAD_STATUSES.includes(facet.value as EnquiryStatus),
                      )
                    : statusFacets
                }
              />
            )}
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
        emptyState={
          <EmptyState
            icon={Inbox}
            title={EMPTY_TITLES[tab]}
            description={
              tab === 'all'
                ? canCreate
                  ? 'Leads from WhatsApp, web forms and email land here. You can also add one by hand.'
                  : 'Leads from WhatsApp, web forms and email will show up here.'
                : 'Try another tab.'
            }
            className="border-none"
            actions={
              tab === 'all' &&
              canCreate && (
                <Button
                  onClick={() => {
                    setCaptureOpen(true);
                  }}
                >
                  <Plus aria-hidden />
                  Add new lead
                </Button>
              )
            }
          />
        }
      />

      {canCreate && rows.length > 0 && (
        <div className="flex justify-end">
          <Button
            onClick={() => {
              setCaptureOpen(true);
            }}
          >
            <Plus aria-hidden />
            Add new lead
          </Button>
        </div>
      )}

      <LeadSourcesCard canViewSettings={canViewSettings} />

      {canCreate && (
        <CaptureLeadDialog
          open={captureOpen}
          onOpenChange={setCaptureOpen}
          onOpenExisting={(contactId) => {
            const latest = rows
              .filter((row) => row.contactId === contactId)
              .sort((a, b) => b.seq - a.seq)[0];
            if (latest) setOpenLead(latest.id);
            else void navigate(contactHref({ contactId }));
          }}
        />
      )}

      <LeadDialog
        lead={openLead}
        canEdit={canEdit}
        onOpenChange={(open) => {
          if (!open) setOpenLead(null);
        }}
        onLose={(row) => {
          setLostReason('');
          setLosing({ rows: [row] });
        }}
      />

      <Dialog
        open={losing !== null}
        onOpenChange={(open) => {
          if (!open) setLosing(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {losing && losing.rows.length > 1
                ? `Mark ${String(losing.rows.length)} leads as lost?`
                : `Mark ${losing?.rows[0]?.contact.fullName ?? ''} · Lead #${String(losing?.rows[0]?.seq ?? '')} as lost?`}
            </DialogTitle>
            <DialogDescription>
              {losing && losing.rows.length > 1
                ? 'Only these leads close. Their contacts stay, and if they ask again it becomes their next lead.'
                : 'Only this lead closes. The contact stays, and if they ask again it becomes their next lead.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="lead-lost-reason">Why was it lost? (optional)</Label>
            <Textarea
              id="lead-lost-reason"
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
            <Button variant="destructive" disabled={updating || bulkPending} onClick={confirmLost}>
              Mark as lost
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
