import '../ds/styles.css';
import { CompanyShell } from '../App';
import { StoreProvider } from '../store/StoreProvider';
import { getCompanyAccount } from '../lib/auth/company-session';

export const metadata = {
  title: {
    default: 'Trukkas',
    template: '%s | Trukkas',
  },
  description: 'Manage jobs, trips, fleet, drivers, earnings, and payouts for your trucking company.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Read on the Next.js server from the httpOnly cookie. Null when nobody is signed in (the sign-in pages).
  const initialAuth = await getCompanyAccount();

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="preconnect" href="https://cdn.fontshare.com" crossOrigin="" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=satoshi@1&display=swap" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&display=swap" />
        {/* Apply the saved theme before first paint so dark mode doesn't flash white. */}
        <script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('trukkas-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;}catch(e){}" }} />
      </head>
      <body style={{ margin: 0 }}>
        <StoreProvider initialAuth={initialAuth}><CompanyShell>{children}</CompanyShell></StoreProvider>
      </body>
    </html>
  );
}