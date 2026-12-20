import { Lock, SendHorizontal, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';

import { PageHeader } from '@/components/data/page-header';
import { WorkflowBadge } from '@/components/feedback/workflow-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardAction } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAccess, useMe } from '@/features/auth';
import { useProducts } from '@/features/products';
import { usePersistedState } from '@/hooks/use-persisted-state';
import { formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';

import {
  DOOR_LEVEL,
  FIELDS,
  LEVEL_LABEL,
  SUGGESTIONS,
  answer,
  type Answer,
  type Door,
} from '../ask';
import { useCrmSnapshot } from '../snapshot';

interface Message {
  id: number;
  who: 'me' | 'ai';
  text: string;
  answer?: Answer;
}

interface Unanswered {
  question: string;
  door: string;
  at: string;
}

const isUnansweredList = (value: unknown): value is Unanswered[] =>
  Array.isArray(value) &&
  value.every(
    (entry) =>
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as Unanswered).question === 'string' &&
      typeof (entry as Unanswered).at === 'string',
  );

const DOOR_ABOUT: Record<Door, string> = {
  customer:
    'Preview what a customer could be told on WhatsApp. It only uses facts marked Customer, and never answers discounts, refunds or complaints.',
  sales: 'Your own leads, follow-ups, quotes, money to collect, and the price list.',
  owner: 'The whole company: sources, team, lost quotes, sales and GST.',
};

const DOOR_NAME: Record<Door, string> = {
  customer: 'Customer',
  sales: 'Sales',
  owner: 'Owner or manager',
};

let nextId = 1;

export default function AskPage() {
  const access = useAccess();
  const me = useMe();
  const snapshot = useCrmSnapshot();
  const products = useProducts();

  const canOwnerDoor = !access.ready || access.can('reports', 'view');
  const doors: Door[] = canOwnerDoor ? ['owner', 'sales', 'customer'] : ['sales', 'customer'];
  const [door, setDoor] = useState<Door>(doors[0] ?? 'sales');
  const [chats, setChats] = useState<Record<Door, Message[]>>({
    customer: [],
    sales: [],
    owner: [],
  });
  const [draft, setDraft] = useState('');
  const [showFields, setShowFields] = useState(false);
  const [unanswered, setUnanswered] = usePersistedState<Unanswered[]>(
    'ask-ai-unanswered',
    [],
    isUnansweredList,
  );
  const scrollRef = useRef<HTMLDivElement>(null);

  const messages = chats[door];
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages.length, door]);

  const ready = !snapshot.loading && !products.isPending;

  const ask = (question: string) => {
    const text = question.trim();
    if (!text || !ready) return;
    const result = answer(door, text, {
      snapshot,
      products: products.data ?? [],
      meId: me.data?.user.id ?? null,
    });
    if (result.kind === 'unknown') {
      setUnanswered((list) =>
        [{ question: text, door: DOOR_NAME[door], at: new Date().toISOString() }, ...list].slice(
          0,
          30,
        ),
      );
    }
    setChats((all) => ({
      ...all,
      [door]: [
        ...all[door],
        { id: nextId++, who: 'me', text },
        {
          id: nextId++,
          who: 'ai',
          text:
            result.kind === 'unknown'
              ? 'I do not know this from your data, and I will not guess. I added it to the Unanswered list so a person can answer.'
              : result.text,
          answer: result,
        },
      ].slice(-40),
    }));
    setDraft('');
  };

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    ask(draft);
  };

  const level = DOOR_LEVEL[door];

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Ask AI"
        badges={<WorkflowBadge kind="ai" />}
        description="Ask about your business in your own words. Answers come from your CRM data, never from guesses."
      />

      <Tabs
        value={door}
        onValueChange={(value) => {
          setDoor(value as Door);
        }}
      >
        <TabsList>
          {doors.map((entry) => (
            <TabsTrigger key={entry} value={entry} className="px-3">
              {DOOR_NAME[entry]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <p className="-mt-3 text-sm text-muted-foreground">{DOOR_ABOUT[door]}</p>

      <Card className="gap-0 py-0">
        <div
          ref={scrollRef}
          className="flex max-h-[min(56vh,520px)] min-h-48 flex-col gap-2 overflow-y-auto p-4"
          aria-live="polite"
        >
          {messages.length === 0 ? (
            <p className="m-auto max-w-sm rounded-lg border border-dashed px-4 py-3 text-center text-sm text-muted-foreground">
              Ask in your own words, or tap a suggestion below.
            </p>
          ) : (
            messages.map((message) =>
              message.who === 'me' ? (
                <p
                  key={message.id}
                  className="max-w-[85%] self-end rounded-2xl rounded-br-sm bg-primary/10 px-3 py-2 text-sm whitespace-pre-wrap"
                >
                  {message.text}
                </p>
              ) : (
                <div key={message.id} className="max-w-[88%] space-y-1 self-start">
                  <p
                    className={cn(
                      'rounded-2xl rounded-bl-sm border px-3 py-2 text-sm whitespace-pre-wrap',
                      message.answer?.kind === 'found'
                        ? 'border-ai/30 bg-ai-muted text-ai-muted-foreground'
                        : 'border-dashed bg-muted/50 text-muted-foreground',
                    )}
                  >
                    {message.text}
                  </p>
                  {message.answer?.used.length ? (
                    <p className="font-mono text-xs text-muted-foreground">
                      Looked at: {message.answer.used.join(', ')}
                    </p>
                  ) : null}
                </div>
              ),
            )
          )}
        </div>
        <form onSubmit={onSubmit} className="flex gap-2 border-t p-3">
          <Input
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
            placeholder={door === 'customer' ? 'What the customer writes' : 'Ask about the company'}
            aria-label="Your question"
            className="rounded-full"
          />
          <Button type="submit" size="icon" aria-label="Ask" disabled={!ready || !draft.trim()}>
            <SendHorizontal aria-hidden />
          </Button>
        </form>
      </Card>

      <div className="flex flex-wrap gap-2">
        {SUGGESTIONS[door].map((suggestion) => (
          <Button
            key={suggestion}
            variant="outline"
            size="sm"
            className="rounded-full"
            disabled={!ready}
            onClick={() => {
              ask(suggestion);
            }}
          >
            <Sparkles aria-hidden />
            {suggestion}
          </Button>
        ))}
        {messages.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={() => {
              setChats((all) => ({ ...all, [door]: [] }));
            }}
          >
            Clear this chat
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>What this door can see</CardTitle>
          <CardAction>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setShowFields((value) => !value);
              }}
            >
              {showFields ? 'Hide' : 'Show'}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {showFields ? (
            <ul className="divide-y rounded-lg border">
              {FIELDS.map(([name, fieldLevel]) => (
                <li
                  key={name}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                >
                  <span>{name}</span>
                  {fieldLevel <= level ? (
                    <Badge
                      variant={fieldLevel === 1 ? 'ai' : fieldLevel === 2 ? 'human' : 'decision'}
                    >
                      {LEVEL_LABEL[fieldLevel]}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-muted-foreground">
                      <Lock aria-hidden />
                      {LEVEL_LABEL[fieldLevel]}, not here
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              Up to {LEVEL_LABEL[level]} level. If the answer is not in your data, it says so and a
              person is asked.
            </p>
          )}
        </CardContent>
      </Card>

      {door === 'owner' && unanswered.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Questions we could not answer</CardTitle>
            <CardAction>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setUnanswered([]);
                }}
              >
                Clear
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            <ul className="divide-y rounded-lg border">
              {unanswered.slice(0, 8).map((entry) => (
                <li key={`${entry.at}-${entry.question}`} className="px-3 py-2 text-sm">
                  <p>{entry.question}</p>
                  <p className="text-xs text-muted-foreground">
                    {entry.door} door, {formatRelativeTime(entry.at)}. Saved in this browser.
                  </p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
