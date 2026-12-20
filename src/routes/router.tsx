import {
  createBrowserRouter,
  Navigate,
  Outlet,
  redirect,
  type RouteObject,
} from 'react-router-dom';

import { PageSkeleton } from '@/components/feedback/page-skeleton';
import { RouteError } from '@/components/feedback/route-error';
import { authRoutes, RequireAuth } from '@/features/auth';
import { automationRoutes } from '@/features/automation';
import { companiesRoutes } from '@/features/companies';
import { contactsRoutes } from '@/features/contacts';
import { dashboardRoutes } from '@/features/dashboard';
import { dealsRoutes } from '@/features/deals';
import { extrasRoutes } from '@/features/extras';
import { hubRoutes } from '@/features/hub';
import { importRoutes } from '@/features/import';
import { leadsRoutes } from '@/features/leads';
import { nurtureRoutes, unsubscribeRoutes } from '@/features/nurture';
import { onboardingRoutes } from '@/features/onboarding';
import { productsRoutes } from '@/features/products';
import { quotesRoutes } from '@/features/quotes';
import { reportsRoutes } from '@/features/reports';
import { settingsRoutes } from '@/features/settings';
import { tasksRoutes } from '@/features/tasks';
import { AppShell } from '@/layouts/app-shell';
import { crumb } from '@/types';

import { paths } from './paths';

/** Children of the app root (/), grouped by workflow stage. */
const appRoutes: RouteObject[] = [
  { index: true, element: <Navigate to={paths.home} replace /> },
  ...dashboardRoutes,

  // Leads
  ...leadsRoutes,
  ...contactsRoutes,
  ...companiesRoutes,
  ...importRoutes,

  // Nurture
  ...nurtureRoutes,

  // Deals
  ...dealsRoutes,
  ...quotesRoutes,
  ...tasksRoutes,

  // Onboarding
  ...onboardingRoutes,
  ...productsRoutes,

  // Reports
  ...reportsRoutes,

  // Call / Text, Money, Ask AI
  ...hubRoutes,

  // Workspace extras
  ...extrasRoutes,

  ...automationRoutes,
  ...settingsRoutes,
];

export const router = createBrowserRouter([
  {
    element: <Outlet />,
    errorElement: <RouteError />,
    hydrateFallbackElement: <PageSkeleton />,
    children: [
      // Old links (bookmarks, emails, notifications) used a /dashboard prefix: drop it.
      {
        path: '/dashboard/*',
        loader: ({ params, request }) =>
          redirect(`/${params['*'] ?? ''}${new URL(request.url).search}`),
      },
      ...authRoutes,
      // Public: the link in nurture email footers.
      ...unsubscribeRoutes,
      {
        // Every app page sits at the root: /home, /contacts, /leads, …
        path: paths.dashboard,
        handle: crumb('Dashboard'),
        element: (
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        ),
        children: [{ errorElement: <RouteError />, children: appRoutes }],
      },
    ],
  },
]);
