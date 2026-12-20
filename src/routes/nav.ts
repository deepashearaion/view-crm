import {
  BarChart3,
  Bot,
  Building2,
  CalendarCheck,
  FileText,
  FolderOpen,
  Home,
  Inbox,
  Package,
  Phone,
  PhoneCall,
  Receipt,
  Settings,
  Sparkles,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import type { WorkflowKind } from '@/components/feedback/workflow-badge';
import type { PermissionAction, PermissionModule } from '@/features/auth';

import { paths, type AppPath } from './paths';

export interface NavItem {
  title: string;
  to: AppPath;
  icon: LucideIcon;
  /** Workflow legend type, shown as a badge for automated/human/decision modules. */
  workflow?: WorkflowKind;
  keywords?: string[];
}

/**
 * One top-level menu entry. The first item is the page the entry opens; any further items are
 * related pages shown underneath it (and in the collapsed rail's flyout).
 */
export interface NavGroup {
  label: string;
  /** Icon for the entry in the menu, the rail and the Home tiles. */
  icon: LucideIcon;
  items: NavItem[];
}

/**
 * The ten menu entries from the CRM design, in its order. Every existing page lives under the
 * entry it belongs to, so nothing is unreachable.
 */
export const navGroups: NavGroup[] = [
  {
    label: 'Home',
    icon: Home,
    items: [
      { title: 'Home', to: paths.home, icon: Home, keywords: ['dashboard', 'today', 'work'] },
    ],
  },
  {
    label: 'Leads',
    icon: Inbox,
    items: [
      {
        title: 'Leads',
        to: paths.leads,
        icon: Inbox,
        workflow: 'ai',
        keywords: ['capture', 'score', 'missed', 'enquiry', 'enquiries'],
      },
      // Hidden for now: Tasks (paths.tasks) and Bulk import (paths.import). Their pages still work.
    ],
  },
  {
    label: 'Contacts',
    icon: Users,
    items: [
      { title: 'Contacts', to: paths.contacts, icon: Users, keywords: ['people', 'customers'] },
      { title: 'Companies', to: paths.companies, icon: Building2, keywords: ['accounts'] },
      {
        title: 'File cabinet',
        to: paths.files,
        icon: FolderOpen,
        keywords: ['documents', 'cabinet'],
      },
    ],
  },
  {
    label: 'Call / Text',
    icon: Phone,
    items: [
      {
        title: 'Call / Text',
        to: paths.talk,
        icon: Phone,
        keywords: ['call', 'whatsapp', 'email', 'message', 'text'],
      },
      {
        title: 'Call recordings',
        to: paths.callRecordings,
        icon: PhoneCall,
        keywords: ['calls', 'recordings', 'logs'],
      },
    ],
  },
  {
    label: 'Quotes',
    icon: FileText,
    items: [
      {
        title: 'Quotes',
        to: paths.quotations,
        icon: FileText,
        keywords: ['quotation', 'give a quote', 'request a quote', 'approval'],
      },
      {
        title: 'Products & services',
        to: paths.products,
        icon: Package,
        keywords: ['products', 'catalog'],
      },
    ],
  },
  {
    label: 'Invoices',
    icon: Receipt,
    items: [{ title: 'Invoices', to: paths.invoices, icon: Receipt, keywords: ['billing', 'gst'] }],
  },
  {
    label: 'Money',
    icon: Wallet,
    items: [
      {
        title: 'Money',
        to: paths.money,
        icon: Wallet,
        keywords: ['collect', 'payments', 'gst', 'cash', 'next 30 days'],
      },
    ],
  },
  {
    label: 'Reports',
    icon: BarChart3,
    items: [{ title: 'Reports', to: paths.reports, icon: BarChart3, keywords: ['analytics'] }],
  },
  {
    label: 'Ask AI',
    icon: Sparkles,
    items: [
      {
        title: 'Ask AI',
        to: paths.ask,
        icon: Sparkles,
        workflow: 'ai',
        keywords: ['assistant', 'question', 'chat'],
      },
    ],
  },
  {
    label: 'Settings',
    icon: Settings,
    items: [
      {
        title: 'Settings',
        to: paths.settings,
        icon: Settings,
        keywords: ['users', 'roles', 'permissions', 'team', 'access'],
      },
      {
        title: 'Automation',
        to: paths.automation,
        icon: Bot,
        workflow: 'ai',
        keywords: ['scoring', 'routing', 'whatsapp', 'reply'],
      },
      { title: 'Attendance', to: paths.attendance, icon: CalendarCheck, keywords: ['leave'] },
    ],
  },
];

export const allNavItems: NavItem[] = navGroups.flatMap((group) => group.items);

export function isItemActive(item: NavItem, pathname: string) {
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

export function isGroupActive(group: NavGroup, pathname: string) {
  return group.items.some((item) => isItemActive(item, pathname));
}

type NavRequirement = readonly [PermissionModule, PermissionAction];

/**
 * Permission needed to see a menu entry (any one of them). Entries not listed are shown to
 * everyone; modules without a backend permission (companies, products, extras) stay visible.
 */
const NAV_REQUIREMENTS: Partial<Record<AppPath, readonly NavRequirement[]>> = {
  [paths.leads]: [['contacts', 'view']],
  [paths.contacts]: [['contacts', 'view']],
  [paths.import]: [['contacts', 'create']],
  [paths.nurture]: [['nurture', 'view']],
  [paths.deals]: [['deals', 'view']],
  [paths.quotations]: [['contacts', 'view']],
  [paths.tasks]: [['tasks', 'view']],
  [paths.onboarding]: [['invoices', 'view']],
  [paths.invoices]: [['invoices', 'view']],
  [paths.money]: [['invoices', 'view']],
  [paths.reports]: [['reports', 'view']],
  [paths.automation]: [['settings', 'view']],
  [paths.settings]: [
    ['users', 'view'],
    ['roles', 'view'],
  ],
};

/** Menu entries the user may open; `can` comes from useAccess(). */
export function visibleNav(
  can: (module: PermissionModule, action: PermissionAction) => boolean,
): NavGroup[] {
  const allowed = (item: NavItem) =>
    NAV_REQUIREMENTS[item.to]?.some(([module, action]) => can(module, action)) ?? true;
  return navGroups
    .map((group) => ({ ...group, items: group.items.filter(allowed) }))
    .filter((group) => group.items.length > 0);
}
