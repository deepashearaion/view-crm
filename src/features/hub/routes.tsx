import type { RouteObject } from 'react-router-dom';

import { crumb } from '@/types';

/** Call / Text, Money and Ask AI. Mounted at the app root (/). */
export const hubRoutes: RouteObject[] = [
  {
    path: 'talk',
    handle: crumb('Call / Text'),
    lazy: () => import('./pages/talk-page').then((m) => ({ Component: m.default })),
  },
  {
    path: 'money',
    handle: crumb('Money'),
    lazy: () => import('./pages/money-page').then((m) => ({ Component: m.default })),
  },
  {
    path: 'ask',
    handle: crumb('Ask AI'),
    lazy: () => import('./pages/ask-page').then((m) => ({ Component: m.default })),
  },
];
