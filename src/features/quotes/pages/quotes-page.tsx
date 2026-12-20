import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, FilePlus2, FileQuestion, FileText, Hourglass, Send } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { DataTable, DataTableColumnHeader } from '@/components/data/data-table';
import { PageHeader } from '@/components/data/page-header';
import { SearchInput } from '@/components/data/search-input';
import { StatCard } from '@/components/data/stat-card';
import { EmptyState } from '@/components/feedback/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAccess } from '@/features/auth';
import { useContacts, type Contact } from '@/features/contacts';
import { formatCurrency, formatRelativeTime, toIstMonth } from '@/lib/format';
import { paths } from '@/routes/paths';

import { QuoteStatusBadge } from '../components/quote-status-badge';
import { NO_ANSWER_DAYS, QUOTE_KIND_LABELS } from '../constants';
import { useCanApproveQuotes, useQuotes } from '../hooks/use-quotes';
import { newQuoteHref } from '../links';
import type { Quote, QuoteStatus } from '../types';

type QuoteTab = 'approval' | 'drafts' | 'sent' | 'accepted' | 'closed' | 'all';

const TABS: readonly { value: QuoteTab; label: string; statuses: readonly QuoteStatus[] | null }[] =
  [
    { value: 'approval', label: 'Needs approval', statuses: ['pending_approval'] },
    { value: 'drafts', label: 'Ready to send', statuses: ['draft', 'approved'] },
    { value: 'sent', label: 'Sent', statuses: ['sent'] },
    { value: 'accepted', label: 'Accepted', statuses: ['accepted'] },
    { value: 'closed', label: 'Closed', statuses: ['rejected', 'declined'] },
    { value: 'all', label: 'All', statuses: null },
  ];

const inTab = (quote: Quote, tab: QuoteTab) => {
  const statuses = TABS.find((entry) => entry.value === tab)?.statuses;
  return !statuses || statuses.includes(quote.status);
};

const quoteHref = (quote: Quote) => `${paths.quotations}/${quote.id}`;

interface Row extends Quote {
  contactName: string;
}

function getColumns(): ColumnDef<Row>[] {
  return [
    {
      id: 'number',
      accessorKey: 'number',
      meta: { label: 'Quote' },
      enableHiding: false,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Quote" />,
      cell: ({ row }) => (
        <Link
          to={quoteHref(row.original)}
          className="font-medium tabular-nums underline-offset-4 hover:underline"
        >
          {row.original.number}
        </Link>
      ),
    },
    {
      id: 'customer',
      accessorFn: (row) => row.contactName,
      meta: { label: 'Customer' },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Customer" />,
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{row.original.contactName || '—'}</p>
          {row.original.enquirySeq !== null && (
            <p className="text-xs text-muted-foreground">Lead #{String(row.original.enquirySeq)}</p>
          )}
        </div>
      ),
    },
    {
      id: 'title',
      accessorKey: 'title',
      meta: { label: 'For' },
      header: ({ column }) => <DataTableColumnHeader column={column} title="For" />,
      cell: ({ getValue }) => <span className="line-clamp-1">{getValue<string>() || '—'}</span>,
    },
    {
      id: 'kind',
      accessorFn: (row) => QUOTE_KIND_LABELS[row.kind],
      meta: { label: 'Type' },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Type" />,
      cell: ({ getValue }) => <Badge variant="outline">{getValue<string>()}</Badge>,
    },
    {
      id: 'status',
      accessorKey: 'status',
      meta: { label: 'Status' },
      enableGlobalFilter: false,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
      cell: ({ row }) => <QuoteStatusBadge status={row.original.status} />,
    },
    {
      id: 'total',
      accessorKey: 'total',
      meta: { label: 'Total' },
      enableGlobalFilter: false,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Total" />,
      cell: ({ row }) => (
        <span className="font-medium tabular-nums">{formatCurrency(row.original.total)}</span>
      ),
    },
    {
      id: 'updated',
      accessorKey: 'updatedAt',
      meta: { label: 'Updated' },
      enableGlobalFilter: false,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Updated" />,
      cell: ({ row }) => (
        <span className="text-muted-foreground">{formatRelativeTime(row.original.updatedAt)}</span>
      ),
    },
  ];
}

export default function QuotesPage() {
  const navigate = useNavigate();
  const access = useAccess();
  const canCreate = access.can('contacts', 'edit');
  const canApprove = useCanApproveQuotes();
  const { data: quotes = [], isPending, error, refetch } = useQuotes();
  const { data: contacts = [] } = useContacts();
  const [now] = useState(() => Date.now());
  const [tab, setTab] = useState<QuoteTab>(canApprove ? 'approval' : 'all');
  const [search, setSearch] = useState('');

  const rows: Row[] = useMemo(() => {
    const names = new Map<string, Contact>(contacts.map((contact) => [contact.id, contact]));
    return quotes
      .map((quote) => ({
        ...quote,
        contactName: quote.contactId ? (names.get(quote.contactId)?.fullName ?? '') : '',
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [quotes, contacts]);

  const stats = useMemo(() => {
    const month = toIstMonth(new Date(now));
    let waiting = 0;
    let sent = 0;
    let sentValue = 0;
    let noAnswer = 0;
    let accepted = 0;
    let acceptedValue = 0;
    const counts = Object.fromEntries(TABS.map((entry) => [entry.value, 0])) as Record<
      QuoteTab,
      number
    >;
    for (const quote of quotes) {
      for (const entry of TABS) if (inTab(quote, entry.value)) counts[entry.value]++;
      if (quote.status === 'pending_approval') waiting++;
      if (quote.status === 'sent') {
        sent++;
        sentValue += quote.total;
        const since = quote.sentAt ? now - new Date(quote.sentAt).getTime() : 0;
        if (since > NO_ANSWER_DAYS * 86_400_000) noAnswer++;
      }
      if (
        quote.status === 'accepted' &&
        quote.answeredAt &&
        toIstMonth(new Date(quote.answeredAt)) === month
      ) {
        accepted++;
        acceptedValue += quote.total;
      }
    }
    return { waiting, sent, sentValue, noAnswer, accepted, acceptedValue, counts };
  }, [quotes, now]);

  const visible = useMemo(() => rows.filter((quote) => inTab(quote, tab)), [rows, tab]);
  const columns = useMemo(() => getColumns(), []);
  const loading = isPending && !error;

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Quotes"
        description="Give a quote yourself from your products and services, or request one and an admin approves it before it goes to the customer."
        actions={
          canCreate && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" asChild>
                <Link to={newQuoteHref('requested')}>
                  <FileQuestion aria-hidden />
                  Request a quote
                </Link>
              </Button>
              <Button asChild>
                <Link to={newQuoteHref('given')}>
                  <FilePlus2 aria-hidden />
                  Give a quote
                </Link>
              </Button>
            </div>
          )
        }
      />

      <section aria-label="Quote summary" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Waiting for approval"
          icon={Hourglass}
          value={stats.waiting}
          hint={canApprove ? 'You can approve these' : 'An admin approves these'}
          loading={loading}
        />
        <StatCard
          label="Sent, waiting for an answer"
          icon={Send}
          value={formatCurrency(stats.sentValue)}
          hint={`${String(stats.sent)} sent · ${String(stats.noAnswer)} with no answer for ${String(NO_ANSWER_DAYS)}+ days`}
          loading={loading}
        />
        <StatCard
          label="Accepted this month"
          icon={CheckCircle2}
          value={formatCurrency(stats.acceptedValue)}
          hint={`${String(stats.accepted)} accepted`}
          loading={loading}
        />
      </section>

      <Tabs
        value={tab}
        onValueChange={(value) => {
          setTab(value as QuoteTab);
        }}
      >
        <TabsList className="flex-wrap">
          {TABS.map((entry) => (
            <TabsTrigger key={entry.value} value={entry.value} className="gap-2">
              {entry.label}
              <Badge
                variant={
                  entry.value === 'approval' && stats.counts.approval > 0 ? 'warm' : 'secondary'
                }
                className="h-4.5 min-w-5 px-1.5 tabular-nums"
              >
                {stats.counts[entry.value]}
              </Badge>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <DataTable
        label="Quotes"
        storageKey="quotes"
        columns={columns}
        data={visible}
        getRowId={(quote) => quote.id}
        globalFilter={search}
        isLoading={isPending}
        error={error}
        onRetry={() => void refetch()}
        onRowClick={(quote) => {
          void navigate(quoteHref(quote));
        }}
        toolbar={() => (
          <SearchInput value={search} onValueChange={setSearch} placeholder="Search quotes…" />
        )}
        emptyState={
          <EmptyState
            icon={FileText}
            title={tab === 'all' ? 'No quotes yet' : 'Nothing here right now'}
            description={
              tab === 'all'
                ? 'Give a quote from your products and services, or request one for an admin to approve.'
                : 'Try another tab.'
            }
            className="border-none"
          />
        }
      />
    </div>
  );
}
