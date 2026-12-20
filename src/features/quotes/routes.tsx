import type { RouteObject } from 'react-router-dom';

import { crumb } from '@/types';

const quotePage = () =>
  import('./pages/quote-page').then(({ default: QuotePage }) => ({ Component: QuotePage }));

/** Mounted at the app root (/). */
export const quotesRoutes: RouteObject[] = [
  {
    path: 'quotations',
    handle: crumb('Quotes'),
    children: [
      {
        index: true,
        lazy: () => import('./pages/quotes-page').then((m) => ({ Component: m.default })),
      },
      { path: 'new', handle: crumb('New quote'), lazy: quotePage },
      { path: ':quoteId', handle: crumb('Quote'), lazy: quotePage },
    ],
  },
];
