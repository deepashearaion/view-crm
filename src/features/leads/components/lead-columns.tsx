import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowRight,
  ExternalLink,
  FilePlus2,
  FileQuestion,
  PanelTop,
  RefreshCw,
  Repeat,
  XCircle,
} from 'lucide-react';

import {
  DataTableColumnHeader,
  DataTableRowActions,
  facetFilterFn,
  type RowAction,
} from '@/components/data/data-table';
import { UserChip } from '@/components/data/user-chip';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { User } from '@/features/auth';
import {
  ENQUIRY_STATUSES,
  OptedOutBadge,
  TemperatureBadge,
  type Contact,
  type Enquiry,
  type EnquiryStatus,
} from '@/features/contacts';
import { formatDateTime, formatRelativeTime } from '@/lib/format';

import { STATUS_MOVES } from '../constants';

/** One lead: an enquiry together with the contact who made it. */
export interface LeadRow extends Enquiry {
  contact: Contact;
}

const statusOrder = (status: string) =>
  ENQUIRY_STATUSES.findIndex((entry) => entry.value === status);

const muted = <span className="text-muted-foreground">—</span>;

interface LeadColumnOptions {
  users: Map<string, User>;
  /** Opens the lead popup. */
  onOpenLead: (row: LeadRow) => void;
  onOpen: (row: LeadRow) => void;
  onQuote: (row: LeadRow, kind: 'given' | 'requested') => void;
  onRescore: (row: LeadRow) => void;
  onSetStatus: (row: LeadRow, status: EnquiryStatus) => void;
  /** contacts.edit: shows quoting, re-scoring and status changes. */
  canEdit: boolean;
}

export function getLeadColumns({
  users,
  onOpenLead,
  onOpen,
  onQuote,
  onRescore,
  onSetStatus,
  canEdit,
}: LeadColumnOptions): ColumnDef<LeadRow>[] {
  return [
    {
      id: 'name',
      accessorFn: (row) =>
        `${row.contact.fullName} ${row.contact.email} ${row.contact.mobile} #${String(row.seq)}`,
      meta: { label: 'Name' },
      enableHiding: false,
      sortingFn: (a, b) =>
        a.original.contact.fullName.localeCompare(b.original.contact.fullName) ||
        a.original.seq - b.original.seq,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-medium">
            <button
              type="button"
              className="truncate text-left underline-offset-4 hover:underline"
              onClick={(event) => {
                event.stopPropagation();
                onOpenLead(row.original);
              }}
            >
              {row.original.contact.fullName || 'Unnamed lead'}
            </button>
            <OptedOutBadge optedOutAt={row.original.contact.optedOutAt} />
          </p>
          <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
            <span className="font-medium text-foreground/80">Lead #{row.original.seq}</span>
            {row.original.seq > 1 && (
              <Badge variant="decision" className="h-4 gap-1 px-1.5 text-[10px]">
                <Repeat aria-hidden className="size-2.5" />
                Asked again
              </Badge>
            )}
            {(row.original.contact.mobile || row.original.contact.email) && (
              <span className="truncate">
                · {row.original.contact.mobile || row.original.contact.email}
              </span>
            )}
          </p>
        </div>
      ),
    },
    {
      id: 'need',
      accessorKey: 'need',
      meta: { label: 'Looking for' },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Looking for" />,
      cell: ({ row }) => (
        <span className="line-clamp-2 max-w-64">
          {row.original.need || row.original.message || muted}
        </span>
      ),
    },
    {
      id: 'score',
      accessorFn: (row) => row.contact.score ?? -1,
      meta: { label: 'Score' },
      enableGlobalFilter: false,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Score" />,
      cell: ({ row }) => <TemperatureBadge contact={row.original.contact} />,
    },
    {
      id: 'status',
      accessorKey: 'status',
      meta: { label: 'Status' },
      filterFn: facetFilterFn,
      enableGlobalFilter: false,
      sortingFn: (a, b) => statusOrder(a.original.status) - statusOrder(b.original.status),
      header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
      cell: ({ row }) => {
        const entry = ENQUIRY_STATUSES.find((item) => item.value === row.original.status);
        return (
          <div className="space-y-0.5">
            <Badge variant={entry?.variant ?? 'secondary'}>
              {entry?.label ?? row.original.status}
            </Badge>
            {row.original.status === 'lost' && row.original.lostReason && (
              <p className="line-clamp-1 text-xs text-muted-foreground">
                {row.original.lostReason}
              </p>
            )}
          </div>
        );
      },
    },
    {
      id: 'source',
      accessorKey: 'source',
      meta: { label: 'Source' },
      filterFn: facetFilterFn,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Source" />,
      cell: ({ getValue }) => getValue<string>() || muted,
    },
    {
      id: 'owner',
      accessorFn: (row) => row.ownerId ?? '',
      meta: { label: 'Owner' },
      filterFn: facetFilterFn,
      enableGlobalFilter: false,
      sortingFn: (a, b) =>
        (users.get(a.original.ownerId ?? '')?.name ?? '').localeCompare(
          users.get(b.original.ownerId ?? '')?.name ?? '',
        ),
      header: ({ column }) => <DataTableColumnHeader column={column} title="Owner" />,
      cell: ({ row }) => (
        <UserChip name={row.original.ownerId ? users.get(row.original.ownerId)?.name : undefined} />
      ),
    },
    {
      id: 'createdAt',
      accessorKey: 'createdAt',
      meta: { label: 'Received', className: 'whitespace-nowrap' },
      sortingFn: 'datetime',
      enableGlobalFilter: false,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Received" />,
      cell: ({ getValue }) => (
        <Tooltip>
          <TooltipTrigger asChild>
            <time dateTime={getValue<string>()} className="text-muted-foreground">
              {formatRelativeTime(getValue<string>())}
            </time>
          </TooltipTrigger>
          <TooltipContent>{formatDateTime(getValue<string>())}</TooltipContent>
        </Tooltip>
      ),
    },
    {
      id: 'actions',
      enableHiding: false,
      enableSorting: false,
      meta: { className: 'w-12 text-right' },
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => {
        const lead = row.original;
        const actions: RowAction[] = [
          {
            label: 'Open lead',
            icon: PanelTop,
            onSelect: () => {
              onOpenLead(lead);
            },
          },
          {
            label: 'Open contact',
            icon: ExternalLink,
            onSelect: () => {
              onOpen(lead);
            },
          },
        ];
        if (canEdit) {
          const open = lead.status !== 'won' && lead.status !== 'lost';
          if (open) {
            actions.push(
              {
                label: 'Give a quote',
                icon: FilePlus2,
                separatorBefore: true,
                onSelect: () => {
                  onQuote(lead, 'given');
                },
              },
              {
                label: 'Request a quote',
                icon: FileQuestion,
                onSelect: () => {
                  onQuote(lead, 'requested');
                },
              },
            );
          }
          actions.push({
            label: 'Re-score',
            icon: RefreshCw,
            separatorBefore: !open,
            onSelect: () => {
              onRescore(lead);
            },
          });
          STATUS_MOVES.filter((move) => move.status !== lead.status).forEach((move, index) => {
            actions.push({
              label: move.label,
              icon: ArrowRight,
              separatorBefore: index === 0,
              onSelect: () => {
                onSetStatus(lead, move.status);
              },
            });
          });
          if (lead.status !== 'lost')
            actions.push({
              label: 'Mark as lost',
              icon: XCircle,
              destructive: true,
              separatorBefore: true,
              onSelect: () => {
                onSetStatus(lead, 'lost');
              },
            });
        }
        return (
          <DataTableRowActions
            label={`Actions for ${lead.contact.fullName} lead #${String(lead.seq)}`}
            actions={actions}
          />
        );
      },
    },
  ];
}
