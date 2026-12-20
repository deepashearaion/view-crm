import { Badge } from '@/components/ui/badge';

import { quoteStatusOf } from '../constants';
import type { QuoteStatus } from '../types';

export function QuoteStatusBadge({ status }: { status: QuoteStatus }) {
  const entry = quoteStatusOf(status);
  return <Badge variant={entry.variant}>{entry.label}</Badge>;
}
