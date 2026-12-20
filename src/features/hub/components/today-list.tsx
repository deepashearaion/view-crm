import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatPaise } from '@/lib/format';

import type { TodayAction, TodayItem } from '../today';

function ActionButton({ action }: { action: TodayAction }) {
  const variant = action.primary ? 'default' : 'outline';
  return (
    <Button size="sm" variant={variant} asChild>
      {action.to.startsWith('tel:') ? (
        <a href={action.to}>{action.label}</a>
      ) : (
        <Link to={action.to}>{action.label}</Link>
      )}
    </Button>
  );
}

interface TodayListProps {
  items: TodayItem[];
  loading?: boolean;
  /** How many to show before "Show all". */
  limit?: number;
}

/** The "Today's work" list from the design: one line each, why it matters, one-tap actions. */
export function TodayList({ items, loading, limit = 5 }: TodayListProps) {
  const [showAll, setShowAll] = useState(false);

  if (loading) {
    return (
      <Card className="py-0">
        <CardContent className="divide-y px-0" aria-busy="true">
          {[0, 1, 2].map((key) => (
            <div key={key} className="space-y-2 px-4 py-3">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </CardContent>
      </Card>
    );
  }

  if (items.length === 0) {
    return (
      <Card>
        <CardContent className="flex items-start gap-3">
          <CheckCircle2 aria-hidden className="mt-0.5 size-5 text-success" />
          <div>
            <p className="font-medium">All done for now.</p>
            <p className="text-sm text-muted-foreground">Nothing is late and nobody is waiting.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const shown = showAll ? items : items.slice(0, limit);
  return (
    <div className="space-y-2">
      <Card className="py-0">
        <CardContent className="px-0">
          <ul className="divide-y">
            {shown.map((item) => (
              <li key={item.id} className="space-y-2 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 font-medium">{item.text}</p>
                  {item.moneyPaise > 0 && (
                    <span className="shrink-0 font-heading font-semibold tabular-nums">
                      {formatPaise(item.moneyPaise)}
                    </span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">{item.why}</p>
                <div className="flex flex-wrap gap-2">
                  {item.actions.map((action) => (
                    <ActionButton key={action.label} action={action} />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {items.length > limit && (
        <Button
          variant="outline"
          className="w-full"
          onClick={() => {
            setShowAll((value) => !value);
          }}
        >
          {showAll ? 'Show fewer' : `Show all ${String(items.length)}`}
        </Button>
      )}
    </div>
  );
}
