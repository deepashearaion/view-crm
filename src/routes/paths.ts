export const paths = {
  signIn: '/signin',
  signUp: '/signup',
  forgotPassword: '/forgot-password',
  resetPassword: '/reset-password',

  /** The app root: opens Home. */
  dashboard: '/',
  home: '/home',

  // Leads stage
  leads: '/leads',
  contacts: '/contacts',
  contactsNew: '/contacts/new',
  companies: '/companies',
  companiesNew: '/companies/new',
  import: '/import',

  // Nurture stage
  nurture: '/nurture',

  // Deals stage
  deals: '/deals',
  tasks: '/tasks',
  quotations: '/quotations',
  quotationsNew: '/quotations/new',

  // Onboarding stage
  onboarding: '/onboarding',
  invoices: '/invoices',
  products: '/products',

  // Reports stage
  reports: '/reports',

  // Hubs from the CRM design
  talk: '/talk',
  money: '/money',
  ask: '/ask',

  // Workspace extras
  attendance: '/attendance',
  files: '/files',
  callRecordings: '/call-recordings',

  automation: '/automation',
  settings: '/settings',
} as const;

export type AppPath = (typeof paths)[keyof typeof paths];
