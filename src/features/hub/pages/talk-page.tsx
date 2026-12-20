import {
  ChevronRight,
  Clock,
  Mail,
  MessageCircle,
  Phone,
  PhoneCall,
  Repeat,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { PageHeader } from '@/components/data/page-header';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAccess } from '@/features/auth';
import type { Contact } from '@/features/contacts';
import { createCallContactResolver, formatDuration, LogCallDialog } from '@/features/extras';
import { taskStatus } from '@/features/tasks';
import { formatPaise, formatRelativeTime, initials, plural } from '@/lib/format';
import { paths } from '@/routes/paths';

import { formatSpan, useCrmSnapshot } from '../snapshot';

interface Channel {
  title: string;
  about: string;
  to: string;
  icon: LucideIcon;
  /** Hidden when the user lacks this permission. */
  needs?: readonly ['settings' | 'nurture', 'view'];
}

/** The channels from the design's Call / Text menu that this CRM can open today. */
const CHANNELS: Channel[] = [
  {
    title: 'Call',
    about: 'Every call, who made it, how long, and the notes',
    to: paths.callRecordings,
    icon: PhoneCall,
  },
  {
    title: 'WhatsApp',
    about: 'Your WhatsApp number and how replies are handled',
    to: `${paths.automation}?tab=whatsapp`,
    icon: MessageCircle,
    needs: ['settings', 'view'],
  },
  {
    title: 'Email',
    about: 'Email steps in your follow-up sequences',
    to: paths.nurture,
    icon: Mail,
    needs: ['nurture', 'view'],
  },
  {
    title: 'Send to many',
    about: 'Offers and updates to people who agreed. Opted-out people are skipped.',
    to: paths.nurture,
    icon: Repeat,
    needs: ['nurture', 'view'],
  },
];

const contactHref = (id: string) => `${paths.contacts}?contact=${encodeURIComponent(id)}`;

interface NextCall {
  contact: Contact;
  reason: string;
  tone: 'destructive' | 'hot' | 'secondary';
  rank: number;
}

export default function TalkPage() {
  const access = useAccess();
  const snapshot = useCrmSnapshot();
  const [logging, setLogging] = useState<Contact | null>(null);

  const channels = CHANNELS.filter(
    (channel) => !channel.needs || !access.ready || access.can(...channel.needs),
  );

  /** Who to call next: late call tasks, then hot leads with no call, then due call tasks. */
  const next = useMemo<NextCall[]>(() => {
    const { now, contactById, quoteValueByContact } = snapshot;
    const byContact = new Map<string, NextCall>();
    const offer = (entry: NextCall) => {
      const current = byContact.get(entry.contact.id);
      if (!current || current.rank < entry.rank) byContact.set(entry.contact.id, entry);
    };
    for (const task of snapshot.tasks) {
      if (task.type !== 'call' || !task.contactId) continue;
      const contact = contactById.get(task.contactId);
      const status = taskStatus(task, now);
      if (!contact || (status !== 'overdue' && status !== 'upcoming')) continue;
      const due = task.dueAt ? new Date(task.dueAt).getTime() : now;
      const late = status === 'overdue';
      offer({
        contact,
        reason: late
          ? `Call was due ${formatSpan(now - due)} ago`
          : `Call due in ${formatSpan(due - now)}`,
        tone: late ? 'destructive' : 'secondary',
        rank: (late ? 3 : 1) * 1e12 + (quoteValueByContact.get(contact.id) ?? 0),
      });
    }
    for (const contact of snapshot.contacts) {
      if (contact.temperature !== 'hot' || !snapshot.openLeadContactIds.has(contact.id)) continue;
      if (snapshot.calledContactIds.has(contact.id)) continue;
      offer({
        contact,
        reason: `Hot lead, no call yet, ${formatSpan(now - new Date(contact.createdAt).getTime())}`,
        tone: 'hot',
        rank: 2 * 1e12 + (quoteValueByContact.get(contact.id) ?? 0),
      });
    }
    return [...byContact.values()].sort((a, b) => b.rank - a.rank).slice(0, 8);
  }, [snapshot]);

  const waiting = useMemo(
    () =>
      snapshot.contacts.filter(
        (contact) =>
          contact.temperature === 'hot' &&
          snapshot.openLeadContactIds.has(contact.id) &&
          !snapshot.calledContactIds.has(contact.id),
      ).length,
    [snapshot],
  );

  const recent = useMemo(() => {
    const resolve = createCallContactResolver(snapshot.contacts);
    return [...snapshot.calls]
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 6)
      .map((call) => ({ call, contact: resolve(call)?.contact }));
  }, [snapshot.calls, snapshot.contacts]);

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Call / Text"
        description="Who to call next, what was said on calls, and messages to many people."
      />

      {!snapshot.loading && waiting > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <Clock aria-hidden className="size-4 shrink-0" />
          <p className="min-w-0 flex-1 font-medium">
            {plural(waiting, 'hot lead')} waiting for a first call.
          </p>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Who to call next</CardTitle>
              <CardDescription>
                Late calls first, then hot leads nobody has called, then calls due soon. Bigger
                quotes come first within each.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              {snapshot.loading ? (
                <div className="space-y-3 px-6">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : next.length === 0 ? (
                <p className="px-6 text-sm text-muted-foreground">
                  Nobody is waiting for a call right now.
                </p>
              ) : (
                <ul className="divide-y">
                  {next.map(({ contact, reason, tone }) => {
                    const value = snapshot.quoteValueByContact.get(contact.id) ?? 0;
                    return (
                      <li key={contact.id} className="flex flex-wrap items-center gap-3 px-6 py-3">
                        <Avatar className="size-9">
                          <AvatarFallback>{initials(contact.fullName)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <Link
                            to={contactHref(contact.id)}
                            className="font-medium hover:underline"
                          >
                            {contact.fullName}
                          </Link>
                          <p className="truncate text-sm text-muted-foreground">
                            {[contact.destination, contact.source].filter(Boolean).join(' · ') ||
                              contact.mobile ||
                              'No phone number'}
                          </p>
                          <Badge variant={tone} className="mt-1">
                            {reason}
                          </Badge>
                        </div>
                        {value > 0 && (
                          <span className="font-heading text-sm font-semibold tabular-nums">
                            {formatPaise(value)}
                          </span>
                        )}
                        <div className="flex gap-2">
                          {contact.mobile && (
                            <Button size="sm" asChild>
                              <a href={`tel:${contact.mobile.replace(/[^\d+]/g, '')}`}>
                                <Phone aria-hidden />
                                Call
                              </a>
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setLogging(contact);
                            }}
                          >
                            Log call
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>What was said on recent calls</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              {recent.length === 0 ? (
                <p className="px-6 text-sm text-muted-foreground">No calls yet.</p>
              ) : (
                <ul className="divide-y">
                  {recent.map(({ call, contact }) => (
                    <li key={call.id} className="flex gap-3 px-6 py-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <PhoneCall aria-hidden className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="font-medium">
                          {contact ? (
                            <Link to={contactHref(contact.id)} className="hover:underline">
                              {contact.fullName}
                            </Link>
                          ) : (
                            call.phone
                          )}
                        </p>
                        <p className="text-muted-foreground">
                          {snapshot.userName(call.ownerId)}, {formatDuration(call.durationSeconds)},{' '}
                          {formatRelativeTime(call.startedAt)}.{' '}
                          {call.notes || 'No notes on this call.'}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="px-6 pt-2">
                <Button variant="link" className="px-0" asChild>
                  <Link to={paths.callRecordings}>Open the call log</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="py-0">
            <CardContent className="px-0">
              <ul className="divide-y">
                {channels.map((channel) => (
                  <li key={channel.title}>
                    <Link
                      to={channel.to}
                      className="flex items-center gap-3 px-4 py-3 outline-hidden hover:bg-muted/60 focus-visible:bg-muted"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <channel.icon aria-hidden className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{channel.title}</span>
                        <span className="block text-sm text-muted-foreground">{channel.about}</span>
                      </span>
                      <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>How calls are saved</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p>
                Calls from your phone line show up in the call log with who made them and how long
                they took. A call you make from your own phone can be logged by hand with “Log
                call”.
              </p>
              <p>Tell callers when a call is recorded.</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {logging && (
        <LogCallDialog
          open
          onOpenChange={(open) => {
            if (!open) setLogging(null);
          }}
          contact={logging}
        />
      )}
    </div>
  );
}
