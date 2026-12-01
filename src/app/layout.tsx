import '../ds/styles.css';
import { CompanyShell } from '../App';
import { StoreProvider } from '../store/StoreProvider';
import { DesktopOnlyNotice } from '../components/DesktopOnlyNotice';
import screenStyles from '../components/DesktopOnlyNotice.module.css';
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
      <body style={{ margin: 0 }}>
        <div className={screenStyles.experience}>
          <StoreProvider initialAuth={initialAuth}><CompanyShell>{children}</CompanyShell></StoreProvider>
        </div>
        <DesktopOnlyNotice />
      </body>
    </html>
  );
}