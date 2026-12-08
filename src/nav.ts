// Shared navigation model. `id` doubles as the route path segment.
export const NAV = [
  {
    section: 'Operations',
    items: [
      { id: 'dashboard', icon: 'layout-dashboard', label: 'Dashboard' },
      { id: 'jobs', icon: 'search', label: 'Find Jobs' },
      { id: 'my-jobs', icon: 'briefcase', label: 'My Jobs' },
      { id: 'trips', icon: 'route', label: 'My Trips' },
      { id: 'fleet', icon: 'truck', label: 'Fleet' },
      { id: 'drivers', icon: 'user', label: 'Drivers' },
      { id: 'maintenance', icon: 'wrench', label: 'Maintenance' },
      { id: 'documents', icon: 'file-text', label: 'Documents' },
    ],
  },
  {
    section: 'Finance',
    items: [
      { id: 'earnings-wallet', icon: 'wallet', label: 'Earnings & Wallet' },
      { id: 'payouts', icon: 'banknote', label: 'Payouts' },
      { id: 'transactions', icon: 'arrow-left-right', label: 'Transactions' },
      { id: 'analytics', icon: 'chart-column', label: 'Reports & Analytics' },
    ],
  },
  {
    section: 'Reputation',
    items: [
      { id: 'ratings-reviews', icon: 'star', label: 'Ratings & Reviews' },
    ],
  },
  {
    section: 'Communication',
    items: [
      { id: 'messages', icon: 'messages-square', label: 'Messages' },
      { id: 'notifications', icon: 'bell', label: 'Notifications' },
      { id: 'support', icon: 'life-buoy', label: 'Support' },
    ],
  },
  {
    section: 'Settings',
    items: [
      { id: 'company-settings', icon: 'settings', label: 'Company Settings' },
    ],
  },
];

// Top-bar search placeholder per list screen, where typing also filters the
// list. Screens without an entry get the general workspace-search placeholder.
export const SEARCH_PLACEHOLDER = {
  jobs: 'Search jobs by ID, route, cargo, forwarder...',
  'my-jobs': 'Search your jobs by ID, trip, route, forwarder...',
  trips: 'Search trips by ID, job, truck, driver...',
  fleet: 'Search trucks, trailers, registration no...',
  drivers: 'Search drivers by name, license, phone...',
  maintenance: 'Search maintenance records, trucks, service type...',
  documents: 'Search documents by truck, type, or driver...',
  'earnings-wallet': 'Search transactions, references...',
  payouts: 'Search payouts, trips, references...',
  transactions: 'Search transactions by reference or description...',
  'ratings-reviews': 'Search reviews by job, driver, forwarder...',
  messages: 'Search drivers or trips...',
  notifications: 'Search notifications...',
  support: 'Search support tickets and help guides...',
  'support-guides': 'Search help guides...',
};
