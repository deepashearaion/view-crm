import { AlertTriangle, CircleCheckBig, Receipt, UserPlus, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { PageHeader } from '@/components/data/page-header';
import { StatCard } from '@/components/data/stat-card';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { displayName, useSessionUser } from '@/features/auth';
import { DAY, TodayList, buildTodayItems, isLate, isOwed, useCrmSnapshot } from '@/features/hub';
import { NO_ANSWER_DAYS, OPEN_STATUSES } from '@/features/quotes';
import { currentMonthRange, useDashboardReport } from '@/features/reports';
import { formatCurrency, formatPaise, plural, toIstMonth } from '@/lib/format';
import { useVisibleNav } from '@/layouts/use-visible-nav';
import { paths, type AppPath } from '@/routes/paths';

function greeting(now: Date): string {
  const hour = now.getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

/** The eight tiles from the design, in its order. */
const TILE_PATHS: AppPath[] = [
  paths.leads,
  paths.contacts,
  paths.talk,
  paths.quotations,
  paths.invoices,
  paths.money,
  paths.reports,
  paths.ask,
];

interface TileInfo {
  sub: string;
  badge?: number;
}

export default function DashboardPage() {
  const user = useSessionUser();
  const [now] = useState(() => new Date());
  const [month] = useState(() => currentMonthRange());
  const sales = useDashboardReport(month);
  const snapshot = useCrmSnapshot();
  const groups = useVisibleNav();

  const items = useMemo(() => buildTodayItems(snapshot), [snapshot]);
  const atStake = items.reduce((total, item) => total + item.moneyPaise, 0);

  /** Quote figures come from the quotes themselves (rupees), not from the old deal pipeline. */
  const quoteStats = useMemo(() => {
    const month = toIstMonth(new Date(snapshot.now));
    let openValue = 0;
    let openCount = 0;
    let acceptedValue = 0;
    let accepted = 0;
    let declined = 0;
    for (const quote of snapshot.quotes) {
      if (OPEN_STATUSES.includes(quote.status)) {
        openValue += quote.total;
        openCount++;
      }
      if (!quote.answeredAt || toIstMonth(new Date(quote.answeredAt)) !== month) continue;
      if (quote.status === 'accepted') {
        accepted++;
        acceptedValue += quote.total;
      } else if (quote.status === 'declined') declined++;
    }
    const answered = accepted + declined;
    return {
      openValue,
      openCount,
      acceptedValue,
      accepted,
      acceptRate: answered ? Math.round((accepted / answered) * 100) : null,
    };
  }, [snapshot.quotes, snapshot.now]);

  const tileInfo = useMemo<Partial<Record<AppPath, TileInfo>>>(() => {
    const leads = snapshot.enquiries.filter(
      (enquiry) => enquiry.status === 'new' || enquiry.status === 'follow_up',
    );
    const fresh = leads.filter(
      (enquiry) => snapshot.now - new Date(enquiry.createdAt).getTime() < DAY,
    ).length;
    const hotIds = new Set(
      leads
        .filter((enquiry) => snapshot.contactById.get(enquiry.contactId)?.temperature === 'hot')
        .map((enquiry) => enquiry.contactId),
    );
    const uncalled = [...hotIds].filter((id) => !snapshot.calledContactIds.has(id)).length;
    const open = snapshot.quotes.filter((quote) => OPEN_STATUSES.includes(quote.status));
    const approvals = snapshot.canApprove
      ? open.filter((quote) => quote.status === 'pending_approval').length
      : 0;
    const unanswered = open.filter(
      (quote) =>
        quote.status === 'sent' &&
        !!quote.sentAt &&
        snapshot.now - new Date(quote.sentAt).getTime() > NO_ANSWER_DAYS * DAY,
    ).length;
    const needsYou = approvals + unanswered;
    const owed = snapshot.invoices.filter(isOwed);
    const late = owed.filter((invoice) => isLate(invoice, snapshot.now)).length;
    const drafts = snapshot.invoices.filter((invoice) => invoice.status === 'draft').length;
    return {
      [paths.leads]: {
        sub: `${String(fresh)} new today, ${String(hotIds.size)} hot`,
        badge: fresh,
      },
      [paths.contacts]: { sub: plural(snapshot.contacts.length, 'person', 'people') },
      [paths.talk]: {
        sub: uncalled
          ? `${plural(uncalled, 'hot lead')} not called yet`
          : 'Every hot lead has had a call',
        badge: uncalled,
      },
      [paths.quotations]: {
        sub: approvals
          ? `${plural(approvals, 'quote')} waiting for your approval`
          : unanswered
            ? `${plural(unanswered, 'quote')} with no answer`
            : `${String(open.length)} open, nothing waiting on you`,
        badge: needsYou,
      },
      [paths.invoices]: {
        sub: drafts
          ? `${plural(drafts, 'draft')} not issued`
          : `${plural(owed.length, 'invoice')} not paid yet`,
      },
      [paths.money]: {
        sub: `${formatPaise(owed.reduce((total, invoice) => total + invoice.balancePaise, 0))} to collect`,
        badge: late,
      },
      [paths.reports]: { sub: 'Company, team and money' },
      [paths.ask]: { sub: 'Ask about your business' },
    };
  }, [snapshot]);

  const visible = new Map(
    groups.flatMap((group) => group.items.map((item) => [item.to, group] as const)),
  );
  const tiles = TILE_PATHS.flatMap((to) => {
    const group = visible.get(to);
    return group && group.items[0]?.to === to ? [{ to, group }] : [];
  });

  const report = sales.data;

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 p-4 sm:p-6">
      <PageHeader
        title={`${greeting(now)}, ${displayName(user)}`}
        description="What needs you today, ordered by the money waiting on it."
      />

      {snapshot.failed.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <p>
            <span className="font-medium">
              Some data did not load: {snapshot.failed.join(', ')}.
            </span>{' '}
            Today’s work may be missing items until it does.
          </p>
        </div>
      )}

      <section aria-label="This month" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Open quote value"
          icon={Wallet}
          loading={snapshot.loading}
          value={formatCurrency(quoteStats.openValue)}
          hint={plural(quoteStats.openCount, 'open quote')}
        />
        <StatCard
          label="Accepted this month"
          icon={CircleCheckBig}
          loading={snapshot.loading}
          value={formatCurrency(quoteStats.acceptedValue)}
          hint={`${plural(quoteStats.accepted, 'quote')}${
            quoteStats.acceptRate === null ? '' : ` · ${String(quoteStats.acceptRate)}% said yes`
          }`}
        />
        <StatCard
          label="New leads this month"
          icon={UserPlus}
          loading={sales.isPending}
          value={sales.isError ? '–' : (report?.newLeads ?? 0)}
          hint={plural(report?.hotLeads ?? 0, 'hot lead')}
        />
        <StatCard
          label="Invoiced this month"
          icon={Receipt}
          loading={sales.isPending}
          value={sales.isError ? '–' : formatPaise(report?.invoicedPaise ?? 0)}
        />
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section aria-labelledby="today-heading" className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="today-heading" className="font-heading text-lg font-semibold">
              Today’s work
            </h2>
            {!snapshot.loading && (
              <span className="text-sm text-muted-foreground">{plural(items.length, 'thing')}</span>
            )}
          </div>
          <TodayList items={items} loading={snapshot.loading} />
          {!snapshot.loading && atStake > 0 && (
            <p className="text-sm text-muted-foreground">
              About {formatPaise(atStake)} of sales are waiting on these.
            </p>
          )}
        </section>

        <section aria-label="Go to" className="grid grid-cols-2 gap-3">
          {tiles.map(({ to, group }) => {
            const info = tileInfo[to];
            return (
              <Link
                key={to}
                to={to}
                className="group/tile rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card className="relative h-full gap-2 py-4 transition-colors group-hover/tile:border-primary">
                  <CardContent className="space-y-2 px-4">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <group.icon aria-hidden className="size-5" />
                    </span>
                    <p className="font-heading font-semibold">{group.label}</p>
                    {info && (
                      <p className="text-sm leading-snug text-muted-foreground">
                        {snapshot.loading ? 'Loading…' : info.sub}
                      </p>
                    )}
                    {!snapshot.loading && info?.badge ? (
                      <Badge variant="destructive" className="absolute top-3 right-3 tabular-nums">
                        {info.badge}
                      </Badge>
                    ) : null}
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </section>
      </div>
    </div>
  );
}
