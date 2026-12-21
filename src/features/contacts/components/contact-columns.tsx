import type { ColumnDef } from '@tanstack/react-table';
import { Eye, Pencil, Trash2 } from 'lucide-react';

import {
  DataTableColumnHeader,
  DataTableRowActions,
  facetFilterFn,
} from '@/components/data/data-table';
import { UserChip } from '@/components/data/user-chip';
import { Badge } from '@/components/ui/badge';
import type { User } from '@/features/auth';
import type { Company, CustomFieldDefinition } from '@/features/companies';
import { formatDate } from '@/lib/format';

import { ENQUIRY_STATUSES } from '../constants';
import type { Contact, ContactFieldValues, Enquiry } from '../types';

import { OptedOutBadge, TemperatureBadge } from './contact-badges';

const enquiryStatusOrder = (status: string | undefined) =>
  ENQUIRY_STATUSES.findIndex((entry) => entry.value === status);

const TEMPERATURE_ORDER = { hot: 3, warm: 2, cold: 1 } as const;

interface ColumnOptions {
  users: Map<string, User>;
  companies: Map<string, Company>;
  /** User-defined fields: each becomes a column after the built-in ones. */
  customFields: CustomFieldDefinition[];
  fieldValues: ContactFieldValues;
  /** Each contact's newest lead (highest #), keyed by contact id. */
  latestLeads: Map<string, Enquiry>;
  onView: (contact: Contact) => void;
  onEdit: (contact: Contact) => void;
  onDelete: (contact: Contact) => void;
  /** contacts.edit: shows Edit. */
  canEdit: boolean;
  /** contacts.delete: shows Delete. */
  canDelete: boolean;
}

export function getContactColumns({
  users,
  companies,
  customFields,
  fieldValues,
  latestLeads,
  onView,
  onEdit,
  onDelete,
  canEdit,
  canDelete,
}: ColumnOptions): ColumnDef<Contact>[] {
  const custom: ColumnDef<Contact>[] = customFields.map((field) => ({
    id: `custom:${field.id}`,
    accessorFn: (contact) => fieldValues[contact.id]?.[field.id] ?? '',
    meta: { label: field.label },
    header: ({ column }) => <DataTableColumnHeader column={column} title={field.label} />,
    enableSorting: field.type !== 'checkbox',
    cell: ({ getValue }) => {
      const value = getValue<string | boolean>();
      if (typeof value === 'boolean') return value ? 'Yes' : 'No';
      return value || <span className="text-muted-foreground">—</span>;
    },
  }));

  /** Who handles the contact now: the newest lead's owner, else the contact's own. */
  const ownerOf = (contact: Contact) => latestLeads.get(contact.id)?.ownerId ?? contact.leadOwnerId;

  return [
    {
      id: 'name',
      accessorKey: 'fullName',
      meta: { label: 'Name' },
      enableHiding: false,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-medium">
            <span className="truncate">{row.original.fullName}</span>
            <OptedOutBadge optedOutAt={row.original.optedOutAt} />
          </p>
          {row.original.email && (
            <p className="truncate text-xs text-muted-foreground">{row.original.email}</p>
          )}
        </div>
      ),
    },
    {
      id: 'email',
      accessorKey: 'email',
      meta: { label: 'Email' },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Email" />,
    },
    {
      id: 'mobile',
      accessorKey: 'mobile',
      meta: { label: 'Mobile', className: 'whitespace-nowrap' },
      header: 'Mobile',
      enableSorting: false,
    },
    {
      id: 'alternateMobile',
      accessorKey: 'alternateMobile',
      meta: { label: 'Alternate mobile', className: 'whitespace-nowrap' },
      header: 'Alternate mobile',
      enableSorting: false,
    },
    {
      id: 'status',
      accessorFn: (contact) => latestLeads.get(contact.id)?.status ?? '',
      meta: { label: 'Lead status' },
      filterFn: facetFilterFn,
      enableGlobalFilter: false,
      sortingFn: (a, b) =>
        enquiryStatusOrder(latestLeads.get(a.original.id)?.status) -
        enquiryStatusOrder(latestLeads.get(b.original.id)?.status),
      header: ({ column }) => <DataTableColumnHeader column={column} title="Lead status" />,
      cell: ({ row }) => {
        const lead = latestLeads.get(row.original.id);
        if (!lead) return <span className="text-muted-foreground">—</span>;
        const entry = ENQUIRY_STATUSES.find((item) => item.value === lead.status);
        return (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <Badge variant={entry?.variant ?? 'secondary'}>{entry?.label ?? lead.status}</Badge>
            {lead.seq > 1 && (
              <span className="text-xs text-muted-foreground">Lead #{lead.seq}</span>
            )}
          </div>
        );
      },
    },
    {
      id: 'temperature',
      accessorFn: (contact) => contact.temperature ?? '',
      meta: { label: 'Lead score' },
      filterFn: facetFilterFn,
      sortingFn: (a, b) =>
        (a.original.temperature ? TEMPERATURE_ORDER[a.original.temperature] : 0) -
          (b.original.temperature ? TEMPERATURE_ORDER[b.original.temperature] : 0) ||
        (a.original.score ?? -1) - (b.original.score ?? -1),
      header: ({ column }) => <DataTableColumnHeader column={column} title="Score" />,
      cell: ({ row }) => <TemperatureBadge contact={row.original} />,
    },
    {
      id: 'owner',
      accessorFn: (contact) => ownerOf(contact) ?? '',
      meta: { label: 'Lead owner' },
      filterFn: facetFilterFn,
      sortingFn: (a, b) =>
        (users.get(ownerOf(a.original) ?? '')?.name ?? '').localeCompare(
          users.get(ownerOf(b.original) ?? '')?.name ?? '',
        ),
      header: ({ column }) => <DataTableColumnHeader column={column} title="Owner" />,
      cell: ({ row }) => {
        const ownerId = ownerOf(row.original);
        return <UserChip name={ownerId ? users.get(ownerId)?.name : undefined} />;
      },
    },
    {
      id: 'source',
      accessorKey: 'source',
      meta: { label: 'Source' },
      filterFn: facetFilterFn,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Source" />,
      cell: ({ getValue }) =>
        getValue<string>() || <span className="text-muted-foreground">—</span>,
    },
    {
      id: 'destination',
      accessorKey: 'destination',
      meta: { label: 'Destination' },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Destination" />,
      cell: ({ getValue }) =>
        getValue<string>() || <span className="text-muted-foreground">—</span>,
    },
    {
      id: 'company',
      accessorFn: (contact) =>
        contact.companyId === null
          ? ''
          : (companies.get(String(contact.companyId))?.name ?? `#${String(contact.companyId)}`),
      meta: { label: 'Company' },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Company" />,
      cell: ({ getValue }) =>
        getValue<string>() || <span className="text-muted-foreground">—</span>,
    },
    ...custom,
    {
      id: 'notes',
      accessorKey: 'notes',
      meta: { label: 'Notes', className: 'max-w-64' },
      header: 'Notes',
      enableSorting: false,
      cell: ({ getValue }) => (
        <p className="truncate text-muted-foreground">{getValue<string>()}</p>
      ),
    },
    {
      id: 'createdAt',
      accessorKey: 'createdAt',
      meta: { label: 'Created', className: 'whitespace-nowrap' },
      sortingFn: 'datetime',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Created" />,
      cell: ({ getValue }) => formatDate(getValue<string>()),
    },
    {
      id: 'updatedAt',
      accessorKey: 'updatedAt',
      meta: { label: 'Modified', className: 'whitespace-nowrap' },
      sortingFn: 'datetime',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Modified" />,
      cell: ({ getValue }) => formatDate(getValue<string>()),
    },
    {
      id: 'actions',
      enableHiding: false,
      enableSorting: false,
      meta: { className: 'w-12 text-right' },
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => (
        <DataTableRowActions
          label={`Actions for ${row.original.fullName}`}
          actions={[
            {
              label: 'View',
              icon: Eye,
              onSelect: () => {
                onView(row.original);
              },
            },
            ...(canEdit
              ? [
                  {
                    label: 'Edit',
                    icon: Pencil,
                    onSelect: () => {
                      onEdit(row.original);
                    },
                  },
                ]
              : []),
            ...(canDelete
              ? [
                  {
                    label: 'Delete',
                    icon: Trash2,
                    destructive: true,
                    separatorBefore: true,
                    onSelect: () => {
                      onDelete(row.original);
                    },
                  },
                ]
              : []),
          ]}
        />
      ),
    },
  ];
}
