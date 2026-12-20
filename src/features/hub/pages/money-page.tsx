import {
  Banknote,
  CalendarRange,
  Download,
  HandCoins,
  Landmark,
  Phone,
  Receipt,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { PageHeader } from '@/components/data/page-header';
import { StatCard } from '@/components/data/stat-card';
import { EmptyState } from '@/components/feedback/empty-state';
import { InlineAlert } from '@/components/feedback/inline-alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAccess } from '@/features/auth';
import {
  PAYMENT_METHODS,
  PaymentStatusBadge,
  RecordPaymentDialog,
  paymentMethodLabel,
  type Invoice,
  type InvoicePayment,
  type InvoiceWithBalance,
} from '@/features/onboarding';
import { downloadCsv, toCsv } from '@/lib/csv';
import {
  formatDate,
  formatPaise,
  plural,
  rupeesToPaise,
  toIstDate,
  toIstMonth,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { paths } from '@/routes/paths';

import { DAY, formatSpan, isLate, isOwed, useCrmSnapshot } from '../snapshot';

type MoneyTab = 'collect' | 'collected' | 'cash' | 'gst';

const TABS: { value: MoneyTab; label: string }[] = [
  { value: 'collect', label: 'To collect' },
  { value: 'collected', label: 'Collected' },
  { value: 'cash', label: 'Next 30 days' },
  { value: 'gst', label: 'GST' },
];

const dueTime = (invoice: Invoice) =>
  invoice.dueDate
    ? new Date(`${invoice.dueDate}T23:59:59+05:30`).getTime()
    : Number.POSITIVE_INFINITY;

const gstOf = (invoice: Invoice) => invoice.cgstPaise + invoice.sgstPaise + invoice.igstPaise;

function CollectTab({
  owed,
  now,
  canRecord,
}: {
  owed: InvoiceWithBalance[];
  now: number;
  canRecord: boolean;
}) {
  const [paying, setPaying] = useState<InvoiceWithBalance | null>(null);
  const late = owed.filter((invoice) => isLate(invoice, now));
  const total = owed.reduce((sum, invoice) => sum + invoice.balancePaise, 0);
  const lateTotal = late.reduce((sum, invoice) => sum + invoice.balancePaise, 0);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard
          label="To collect"
          icon={HandCoins}
          value={formatPaise(total)}
          hint={plural(owed.length, 'invoice')}
        />
        <StatCard
          label="Already late"
          icon={CalendarRange}
          value={
            <span className={cn(lateTotal > 0 && 'text-destructive')}>
              {formatPaise(lateTotal)}
            </span>
          }
          hint={plural(late.length, 'invoice')}
        />
      </div>
      {owed.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title="Nothing waiting to be collected"
          description="Issued invoices show here until they are settled."
        />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <ul className="divide-y">
              {[...owed]
                .sort((a, b) => dueTime(a) - dueTime(b))
                .map((invoice) => {
                  const isLateNow = isLate(invoice, now);
                  return (
                    <li key={invoice.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 font-medium">
                          {invoice.billToName || 'Customer'}
                          {invoice.paymentState === 'partly_paid' && (
                            <PaymentStatusBadge state="partly_paid" />
                          )}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {invoice.number ?? 'Invoice'}.{' '}
                          {invoice.paidPaise > 0 &&
                            `${formatPaise(invoice.paidPaise)} of ${formatPaise(invoice.totalPaise)} paid. `}
                          {isLateNow ? (
                            <span className="text-destructive">
                              {formatSpan(now - dueTime(invoice))} late
                            </span>
                          ) : invoice.dueDate ? (
                            `Due ${formatDate(invoice.dueDate)}`
                          ) : (
                            'No due date'
                          )}
                        </p>
                      </div>
                      <span className="font-heading font-semibold tabular-nums">
                        {formatPaise(invoice.balancePaise)}
                      </span>
                      <div className="flex gap-2">
                        {canRecord && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setPaying(invoice);
                            }}
                          >
                            <Banknote aria-hidden />
                            Mark as paid
                          </Button>
                        )}
                        {invoice.billToPhone && (
                          <Button size="sm" variant="outline" asChild>
                            <a href={`tel:${invoice.billToPhone.replace(/[^\d+]/g, '')}`}>
                              <Phone aria-hidden />
                              Remind
                            </a>
                          </Button>
                        )}
                        <Button size="sm" variant="outline" asChild>
                          <Link to={`${paths.invoices}/${invoice.id}`}>Open</Link>
                        </Button>
                      </div>
                    </li>
                  );
                })}
            </ul>
          </CardContent>
        </Card>
      )}
      <p className="text-sm text-muted-foreground">
        Every issued invoice that is not cancelled shows here until it is paid in full. Mark it as
        paid when the money comes in (cash, UPI, bank transfer, …) and it moves to Collected. A part
        payment leaves the rest here.
      </p>
      <RecordPaymentDialog
        invoice={paying}
        balancePaise={paying?.balancePaise ?? 0}
        onOpenChange={(open) => {
          if (!open) setPaying(null);
        }}
      />
    </div>
  );
}

type Period = 'month' | 'last_month' | '30' | 'all';

const PERIODS: { value: Period; label: string }[] = [
  { value: 'month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: '30', label: 'Last 30 days' },
  { value: 'all', label: 'All' },
];

function inPeriod(paidOn: string, period: Period, now: number): boolean {
  const today = new Date(now);
  if (period === 'all') return true;
  if (period === 'month') return paidOn.startsWith(toIstMonth(today));
  if (period === 'last_month') {
    const first = new Date(`${toIstMonth(today)}-01T12:00:00+05:30`);
    first.setUTCDate(0);
    return paidOn.startsWith(toIstMonth(first));
  }
  return paidOn >= toIstDate(new Date(now - 29 * DAY));
}

function CollectedTab({
  payments,
  invoiceById,
  now,
}: {
  payments: InvoicePayment[];
  invoiceById: Map<string, Invoice>;
  now: number;
}) {
  const [period, setPeriod] = useState<Period>('month');
  const shown = useMemo(
    () =>
      payments
        .filter((payment) => inPeriod(payment.paidOn, period, now))
        .sort((a, b) => b.paidOn.localeCompare(a.paidOn) || b.createdAt.localeCompare(a.createdAt)),
    [payments, period, now],
  );
  const total = shown.reduce((sum, payment) => sum + payment.amountPaise, 0);
  const byMethod = PAYMENT_METHODS.map((method) => {
    const list = shown.filter((payment) => payment.method === method.value);
    return {
      ...method,
      count: list.length,
      paise: list.reduce((sum, payment) => sum + payment.amountPaise, 0),
    };
  }).filter((method) => method.count > 0);
  const periodLabel = PERIODS.find((entry) => entry.value === period)?.label ?? '';

  const download = () => {
    const csv = toCsv(shown, [
      { header: 'Received on', value: (payment) => payment.paidOn },
      { header: 'Invoice', value: (payment) => invoiceById.get(payment.invoiceId)?.number },
      { header: 'Customer', value: (payment) => invoiceById.get(payment.invoiceId)?.billToName },
      { header: 'Method', value: (payment) => paymentMethodLabel(payment.method) },
      { header: 'Reference', value: (payment) => payment.reference },
      { header: 'Amount (₹)', value: (payment) => payment.amountPaise / 100 },
      { header: 'Note', value: (payment) => payment.note },
    ]);
    downloadCsv(`payments-${period}-${toIstDate(new Date(now))}`, csv);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Period">
        {PERIODS.map((entry) => (
          <Button
            key={entry.value}
            size="sm"
            variant={period === entry.value ? 'default' : 'outline'}
            aria-pressed={period === entry.value}
            onClick={() => {
              setPeriod(entry.value);
            }}
          >
            {entry.label}
          </Button>
        ))}
        <Button
          size="sm"
          variant="ghost"
          className="ms-auto"
          onClick={download}
          disabled={shown.length === 0}
        >
          <Download aria-hidden />
          Download
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard
          label={`Collected, ${periodLabel.toLowerCase()}`}
          icon={Wallet}
          value={formatPaise(total)}
          hint={plural(shown.length, 'payment')}
        />
        <StatCard
          label="By how they paid"
          icon={Banknote}
          value={
            byMethod.length === 0 ? (
              '—'
            ) : (
              <span className="flex flex-wrap gap-x-4 gap-y-1 text-base">
                {byMethod.map((method) => (
                  <span key={method.value} className="tabular-nums">
                    <span className="font-normal text-muted-foreground">{method.label}</span>{' '}
                    {formatPaise(method.paise)}
                  </span>
                ))}
              </span>
            )
          }
        />
      </div>
      {shown.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No payments in this period"
          description="Mark an invoice as paid from To collect or the invoice page, and the payment shows here."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Received on</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Invoice</TableHead>
                <TableHead>Paid by</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((payment) => {
                const invoice = invoiceById.get(payment.invoiceId);
                return (
                  <TableRow key={payment.id}>
                    <TableCell className="whitespace-nowrap">
                      {formatDate(payment.paidOn)}
                    </TableCell>
                    <TableCell>{invoice?.billToName || 'Customer'}</TableCell>
                    <TableCell>
                      <Link
                        to={`${paths.invoices}/${encodeURIComponent(payment.invoiceId)}`}
                        className="tabular-nums underline-offset-4 hover:underline"
                      >
                        {invoice?.number ?? 'Invoice'}
                      </Link>
                    </TableCell>
                    <TableCell>{paymentMethodLabel(payment.method)}</TableCell>
                    <TableCell className="max-w-48 truncate text-muted-foreground">
                      {payment.reference || payment.note || '—'}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatPaise(payment.amountPaise)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

interface Week {
  label: string;
  invoicedPaise: number;
  likelyPaise: number;
}

function CashTab({ weeks }: { weeks: Week[] }) {
  const max = Math.max(1, ...weeks.map((week) => week.invoicedPaise + week.likelyPaise));
  const invoiced = weeks.reduce((sum, week) => sum + week.invoicedPaise, 0);
  const likely = weeks.reduce((sum, week) => sum + week.likelyPaise, 0);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard
          label="Invoices due"
          icon={Receipt}
          value={formatPaise(invoiced)}
          hint="Next 4 weeks, late ones included"
        />
        <StatCard
          label="Likely from open quotes"
          icon={Landmark}
          value={formatPaise(likely)}
          hint="Sent quotes × how often customers say yes"
        />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Week by week</CardTitle>
          <CardDescription className="flex flex-wrap gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-sm bg-primary" /> Invoices due
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-sm bg-primary/35" /> Likely from quotes
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {weeks.map((week) => (
            <div
              key={week.label}
              className="grid grid-cols-[6.5rem_minmax(0,1fr)_auto] items-center gap-3 text-sm"
            >
              <span className="text-muted-foreground">{week.label}</span>
              <span className="flex h-3.5 overflow-hidden rounded-r bg-muted">
                <span
                  className="bg-primary"
                  style={{ width: `${String((week.invoicedPaise / max) * 100)}%` }}
                />
                <span
                  className="bg-primary/35"
                  style={{ width: `${String((week.likelyPaise / max) * 100)}%` }}
                />
              </span>
              <span className="font-medium tabular-nums">
                {formatPaise(week.invoicedPaise + week.likelyPaise)}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
      <p className="text-sm text-muted-foreground">
        In = invoices due that week, plus sent quotes whose validity ends that week, times how often
        customers accept a quote. Money going out (bills, salaries) is not kept in the CRM, so it is
        not shown. A guess, not a promise.
      </p>
    </div>
  );
}

interface GstMonth {
  month: string;
  label: string;
  count: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
}

function GstTab({ issued }: { issued: Invoice[] }) {
  const months = useMemo(() => {
    const map = new Map<string, GstMonth>();
    for (const invoice of issued) {
      const date = invoice.issueDate ?? invoice.issuedAt?.slice(0, 10);
      if (!date) continue;
      const month = date.slice(0, 7);
      const row =
        map.get(month) ??
        ({
          month,
          label: new Date(`${month}-01T00:00:00`).toLocaleDateString('en-IN', {
            month: 'short',
            year: 'numeric',
          }),
          count: 0,
          taxablePaise: 0,
          cgstPaise: 0,
          sgstPaise: 0,
          igstPaise: 0,
        } satisfies GstMonth);
      row.count++;
      row.taxablePaise += invoice.taxablePaise;
      row.cgstPaise += invoice.cgstPaise;
      row.sgstPaise += invoice.sgstPaise;
      row.igstPaise += invoice.igstPaise;
      map.set(month, row);
    }
    return [...map.values()].sort((a, b) => b.month.localeCompare(a.month)).slice(0, 12);
  }, [issued]);

  const latest = months[0];
  const download = () => {
    const csv = toCsv(issued, [
      { header: 'Date', value: (invoice) => invoice.issueDate },
      { header: 'Invoice', value: (invoice) => invoice.number },
      { header: 'Customer', value: (invoice) => invoice.billToName },
      { header: 'Customer GSTIN', value: (invoice) => invoice.billToGstin },
      { header: 'Place of supply', value: (invoice) => invoice.placeOfSupply },
      { header: 'Taxable (₹)', value: (invoice) => invoice.taxablePaise / 100 },
      { header: 'CGST (₹)', value: (invoice) => invoice.cgstPaise / 100 },
      { header: 'SGST (₹)', value: (invoice) => invoice.sgstPaise / 100 },
      { header: 'IGST (₹)', value: (invoice) => invoice.igstPaise / 100 },
      { header: 'Total (₹)', value: (invoice) => invoice.totalPaise / 100 },
    ]);
    downloadCsv(`gst-invoices-${new Date().toISOString().slice(0, 10)}`, csv);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard
          label={latest ? `GST charged, ${latest.label}` : 'GST charged'}
          icon={Landmark}
          value={formatPaise(latest ? latest.cgstPaise + latest.sgstPaise + latest.igstPaise : 0)}
          hint={latest ? plural(latest.count, 'invoice') : 'No issued invoices yet'}
        />
        <StatCard
          label="GST on all issued invoices"
          icon={Receipt}
          value={formatPaise(issued.reduce((sum, invoice) => sum + gstOf(invoice), 0))}
          hint={plural(issued.length, 'invoice')}
        />
      </div>
      {months.length > 0 && (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Invoices</TableHead>
                <TableHead className="text-right">Taxable</TableHead>
                <TableHead className="text-right">CGST</TableHead>
                <TableHead className="text-right">SGST</TableHead>
                <TableHead className="text-right">IGST</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {months.map((row) => (
                <TableRow key={row.month}>
                  <TableCell>{row.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.count}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatPaise(row.taxablePaise)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatPaise(row.cgstPaise)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatPaise(row.sgstPaise)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatPaise(row.igstPaise)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Card>
        <CardHeader>
          <CardTitle>For your accountant</CardTitle>
          <CardDescription>
            One file with every issued invoice: date, customer, GSTIN, taxable amount and GST. We do
            not file GST for you, and GST paid on purchases is not kept here.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={download} disabled={issued.length === 0}>
            <Download aria-hidden />
            Download the file
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export default function MoneyPage() {
  const snapshot = useCrmSnapshot();
  const access = useAccess();
  const canRecord = access.can('invoices', 'edit');
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.find((entry) => entry.value === searchParams.get('tab'))?.value ?? 'collect';

  const { now } = snapshot;
  const owed = useMemo(() => snapshot.invoices.filter(isOwed), [snapshot.invoices]);

  /** Share of answered quotes the customer accepted; a coin toss until there is history. */
  const acceptRate = useMemo(() => {
    const accepted = snapshot.quotes.filter((quote) => quote.status === 'accepted').length;
    const declined = snapshot.quotes.filter((quote) => quote.status === 'declined').length;
    return accepted + declined >= 3 ? accepted / (accepted + declined) : 0.5;
  }, [snapshot.quotes]);

  const weeks = useMemo<Week[]>(() => {
    const labels = ['This week', 'Next week', 'In 2 weeks', 'In 3 weeks'];
    return labels.map((label, index) => {
      const start = now + index * 7 * DAY;
      const end = start + 7 * DAY;
      const inWeek = (time: number) => (index === 0 ? time < end : time >= start && time < end);
      const invoicedPaise = owed
        .filter((invoice) => invoice.dueDate && inWeek(dueTime(invoice)))
        .reduce((sum, invoice) => sum + invoice.balancePaise, 0);
      const likelyPaise = snapshot.quotes
        .filter((quote) => {
          if (quote.status !== 'sent' || !quote.validUntil) return false;
          const time = new Date(`${quote.validUntil}T12:00:00+05:30`).getTime();
          return time >= now && inWeek(time);
        })
        .reduce((sum, quote) => sum + Math.round(rupeesToPaise(quote.total) * acceptRate), 0);
      return { label, invoicedPaise, likelyPaise };
    });
  }, [owed, snapshot.quotes, acceptRate, now]);

  const issued = useMemo(
    () => snapshot.invoices.filter((invoice) => invoice.status === 'issued'),
    [snapshot.invoices],
  );
  const invoiceById = useMemo(
    () => new Map<string, Invoice>(snapshot.invoices.map((invoice) => [invoice.id, invoice])),
    [snapshot.invoices],
  );

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Money"
        description="Who owes you, what has come in, what should come in over the next month, and GST for your accountant."
        actions={
          <Button variant="outline" asChild>
            <Link to={paths.invoices}>
              <Receipt aria-hidden />
              Invoices
            </Link>
          </Button>
        }
      />

      {snapshot.failed.includes('invoices') && (
        <InlineAlert>Invoices did not load, so the amounts below may be missing.</InlineAlert>
      )}
      {snapshot.failed.includes('payments') && (
        <InlineAlert>
          Payments did not load, so paid invoices may still show as owed and Collected may be empty.
        </InlineAlert>
      )}

      <Tabs
        value={tab}
        onValueChange={(value) => {
          setSearchParams(
            (params) => {
              const next = new URLSearchParams(params);
              next.set('tab', value);
              return next;
            },
            { replace: true },
          );
        }}
        className="gap-4"
      >
        <TabsList>
          {TABS.map((entry) => (
            <TabsTrigger key={entry.value} value={entry.value} className="px-3">
              {entry.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {snapshot.loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <>
            <TabsContent value="collect">
              <CollectTab owed={owed} now={now} canRecord={canRecord} />
            </TabsContent>
            <TabsContent value="collected">
              <CollectedTab payments={snapshot.payments} invoiceById={invoiceById} now={now} />
            </TabsContent>
            <TabsContent value="cash">
              <CashTab weeks={weeks} />
            </TabsContent>
            <TabsContent value="gst">
              <GstTab issued={issued} />
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}
