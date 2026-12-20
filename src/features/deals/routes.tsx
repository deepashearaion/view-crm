import type { RouteObject } from 'react-router-dom';

import { crumb } from '@/types';

/** Mounted at the app root (/). */
export const dealsRoutes: RouteObject[] = [
  {
    path: 'deals',
    handle: crumb('Pipeline'),
    lazy: () => import('./pages/pipeline-page').then((m) => ({ Component: m.default })),
  },
];
