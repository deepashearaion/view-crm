import type { RouteObject } from 'react-router-dom';

import { crumb } from '@/types';

/** Mounted at the app root (/). */
export const reportsRoutes: RouteObject[] = [
  {
    path: 'reports',
    handle: crumb('Reports'),
    lazy: () => import('./pages/reports-page').then((m) => ({ Component: m.default })),
  },
];
