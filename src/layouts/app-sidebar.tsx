import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';
import { isGroupActive, isItemActive, type NavGroup, type NavItem } from '@/routes/nav';
import { paths } from '@/routes/paths';

import { RailNav } from './sidebar-rail-nav';
import { useVisibleNav } from './use-visible-nav';

const legend = [
  { label: 'AI', className: 'bg-ai-muted border-ai/40' },
  { label: 'Human', className: 'bg-human-muted border-human/40' },
  { label: 'Decision', className: 'bg-decision-muted border-decision/40' },
] as const;

const badgeTone = {
  ai: 'text-ai-muted-foreground bg-ai-muted',
  human: 'text-human-muted-foreground bg-human-muted',
  decision: 'text-decision-muted-foreground bg-decision-muted',
} as const;

const badgeLabel = { ai: 'AI', human: 'Rep', decision: 'Gate' } as const;

function WorkflowTag({ item, className }: { item: NavItem; className?: string }) {
  if (!item.workflow) return null;
  return (
    <span
      className={cn(
        'ml-auto h-4.5 shrink-0 rounded-full px-1.5 text-[0.65rem] leading-4.5 font-semibold',
        badgeTone[item.workflow],
        className,
      )}
    >
      {badgeLabel[item.workflow]}
    </span>
  );
}

/**
 * A top-level entry. Its related pages show underneath while you are in that section, so the
 * menu stays at ten lines the rest of the time.
 */
function NavEntry({ group, pathname }: { group: NavGroup; pathname: string }) {
  const [main, ...related] = group.items;
  if (!main) return null;
  const sectionActive = isGroupActive(group, pathname);
  const mainActive = isItemActive(main, pathname);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={mainActive || (sectionActive && related.length === 0)}
        tooltip={group.label}
        className="h-8"
      >
        <Link to={main.to} aria-current={mainActive ? 'page' : undefined}>
          <group.icon aria-hidden />
          <span>{group.label}</span>
        </Link>
      </SidebarMenuButton>
      {related.length === 0 && main.workflow && (
        <SidebarMenuBadge
          className={cn(
            'h-4.5 rounded-full px-1.5 text-[0.65rem] font-semibold',
            badgeTone[main.workflow],
          )}
        >
          {badgeLabel[main.workflow]}
        </SidebarMenuBadge>
      )}
      {related.length > 0 && sectionActive && (
        <SidebarMenuSub>
          {related.map((item) => {
            const active = isItemActive(item, pathname);
            return (
              <SidebarMenuSubItem key={item.to}>
                <SidebarMenuSubButton asChild isActive={active}>
                  <Link to={item.to} aria-current={active ? 'page' : undefined}>
                    <item.icon aria-hidden />
                    <span>{item.title}</span>
                    <WorkflowTag item={item} />
                  </Link>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            );
          })}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  );
}

export function AppSidebar() {
  const { pathname } = useLocation();
  const { state, isMobile } = useSidebar();
  const rail = state === 'collapsed' && !isMobile;
  const groups = useVisibleNav();

  // Keep the current page's entry in view when the menu is taller than the screen.
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    contentRef.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [pathname, rail]);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem className="group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center">
            <SidebarMenuButton size="lg" asChild tooltip="Climetaverse">
              <Link to={paths.home}>
                <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
                  C
                </span>
                <span className="grid flex-1 text-left leading-tight">
                  <span className="truncate font-heading font-semibold">CRM</span>
                  <span className="truncate text-xs text-muted-foreground">by Climetaverse</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      {/* A visible thin scrollbar shows there is more below on short screens. */}
      <SidebarContent
        ref={contentRef}
        className="[scrollbar-width:thin] [scrollbar-color:var(--sidebar-border)_transparent] group-data-[collapsible=icon]:overflow-y-auto"
      >
        {rail ? (
          <RailNav groups={groups} pathname={pathname} className="px-1.5 py-1.5" />
        ) : (
          <SidebarGroup>
            <SidebarGroupContent>
              <nav aria-label="Main">
                <SidebarMenu>
                  {groups.map((group) => (
                    <NavEntry key={group.label} group={group} pathname={pathname} />
                  ))}
                </SidebarMenu>
              </nav>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter>
        <ul
          aria-label="Workflow legend"
          className="flex flex-wrap gap-x-3 gap-y-1 px-2 pb-1 text-[0.7rem] text-muted-foreground group-data-[collapsible=icon]:hidden"
        >
          {legend.map((entry) => (
            <li key={entry.label} className="flex items-center gap-2">
              <span aria-hidden className={cn('size-2.5 rounded-sm border', entry.className)} />
              {entry.label}
            </li>
          ))}
        </ul>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
