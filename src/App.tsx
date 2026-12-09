// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
"use client";


import React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation.js";
import { useDispatch, useSelector } from "react-redux";
import {
  AppShell,
  CompanySwitcher,
  CountBadge,
  Sidebar,
  SidebarNavItem,
  SidebarSectionLabel,
  TopBar,
} from "./ds";
import { NAV, SEARCH_PLACEHOLDER } from "./nav";
import { useLogoutAccountMutation } from "./store/features/auth/authApi";
import { NotificationLiveUpdates } from "./store/features/notifications/NotificationLiveUpdates";
import { useGetNotificationUnreadCountQuery } from "./store/features/notifications/notificationsApi";
import { setActiveCompany, clearSession } from "./store/features/auth/authSlice";
import { baseApi } from "./store/api/baseApi";
import { AppLoadingScreen } from "./components/AppLoadingScreen";
import { ToastHost } from "./components/Toast";
import { AnnouncementBanner } from "./components/AnnouncementBanner";
import { AssignmentDeadlineBanner } from "./components/AssignmentDeadlineBanner";
import { useGetMessageUnreadCountQuery } from "./store/features/messages/messagesApi";
import { useGetPayoutRecordsQuery } from "./store/features/payouts/payoutsApi";
import { useGetAvailableJobsQuery, useGetJobDetailQuery, useGetMyJobsQuery } from "./store/features/jobs/jobsApi";
import { onScreenSearch } from "./pageSearch";
import { searchWorkspace } from "./domain/search";
import { useGetCompanyTripsQuery } from "./store/features/trips/tripsApi";
import { useGetFleetQuery } from "./store/features/fleet/fleetApi";
import { useGetCompanyDriversQuery } from "./store/features/drivers/driversApi";

const PUBLIC_ROUTES = new Set([
  "/login",
  "/forgot-password",
  "/reset-password",
  "/signed-out",
  "/signup",
  "/accept-invite",
  "/join-team",
]);

function JobNavigationObserver({ pathname, onChange }) {
  const params = useSearchParams();
  const ids = params.getAll('jobId');
  const id = pathname === '/jobs/detail' ? ids.length === 1 ? ids[0] : null
    : /^\/jobs\/[^/]+$/.test(pathname) ? pathname.split('/')[2] : null;
  React.useEffect(() => { onChange(id); }, [id, onChange]);
  return null;
}

export function CompanyShell({ children }) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [globalSearch, setGlobalSearch] = React.useState("");
  const [mounted, setMounted] = React.useState(false);
  const [loggingOut, setLoggingOut] = React.useState(false);
  const account = useSelector((state) => state.auth.account);
  const dispatch = useDispatch();
  const [logoutAccount] = useLogoutAccountMutation();
  const pathname = usePathname();
  const { data: notificationCount } = useGetNotificationUnreadCountQuery(undefined, {
    skip: !account || loggingOut || PUBLIC_ROUTES.has(pathname),
    refetchOnMountOrArgChange: true,
  });
  const company = account ? { id: account.companyIds[0], name: account.companyName } : null;
  const unreadCount = notificationCount ?? null;
  const { currentData: unreadMessages } = useGetMessageUnreadCountQuery(undefined, {
    skip: !account || loggingOut || PUBLIC_ROUTES.has(pathname),
    pollingInterval: 60_000,
    skipPollingIfUnfocused: true,
  });
  const router = useRouter();
  const [routeJobId, setRouteJobId] = React.useState(null);
  const { currentData: routeJob } = useGetJobDetailQuery(routeJobId, { skip: !account || loggingOut || !routeJobId || PUBLIC_ROUTES.has(pathname) });
  const jobSearchDisabled = !account || loggingOut || PUBLIC_ROUTES.has(pathname) || !globalSearch.trim();
  const { data: availableJobs, isLoading: s1, error: e1 } = useGetAvailableJobsQuery(undefined, { skip: jobSearchDisabled });
  const { data: myJobs, isLoading: s2, error: e2 } = useGetMyJobsQuery(undefined, { skip: jobSearchDisabled });
  const jobs = React.useMemo(() => [...new Map([...(availableJobs ?? []), ...(myJobs ?? [])].map((job) => [job.id, job])).values()], [availableJobs, myJobs]);
  const { data: companyTrips, isLoading: s3, error: e3 } = useGetCompanyTripsQuery(undefined, {
    skip: !account || loggingOut || PUBLIC_ROUTES.has(pathname) || !globalSearch.trim(),
  });
  const trips = companyTrips || [];
  const { data: companyFleet, isLoading: s4, error: e4 } = useGetFleetQuery(undefined, { skip: jobSearchDisabled });
  const trucks = companyFleet ?? [];
  const { data: companyDrivers, isLoading: s5, error: e5 } = useGetCompanyDriversQuery(undefined, { skip: jobSearchDisabled });
  const drivers = companyDrivers ?? [];
  const { data: payoutData, isLoading: s6, error: e6 } = useGetPayoutRecordsQuery(undefined, { skip: jobSearchDisabled });
  const payouts = payoutData?.records ?? [];
  const [section, detailId] = pathname.split("/").slice(1);
  // A won/past job's detail page belongs to My Jobs; open requests to Find Jobs.
  const wonJob = section === "jobs" && detailId && (routeJob && !['Pending', 'Quoted', '—'].includes(routeJob.status)
    || jobs.find((j) => j.id === detailId && !['Pending', 'Quoted', '—'].includes(j.status)));
  const activeId = wonJob ? "my-jobs" : section || "dashboard";
  // List screens filter as you type and name what they search; everywhere the
  // dropdown offers matches from across the workspace.
  const searchKey = pathname === "/support/guides" ? "support-guides" : !detailId && activeId;
  const searchPlaceholder = SEARCH_PLACEHOLDER[searchKey] || "Search jobs, trips, trucks, drivers...";
  const searchLoading = s1 && s2 && s3 && s4 && s5 && s6;
  const searchUnavailable = Boolean(e1 || e2 || e3 || e4 || e5 || e6);
  const searchResults = React.useMemo(
    () => searchWorkspace(globalSearch, { jobs, trips, trucks, drivers, payouts }),
    [globalSearch, jobs, trips, trucks, drivers, payouts],
  );

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!mounted || PUBLIC_ROUTES.has(pathname) || account || loggingOut) return;
    const target = pathname + window.location.search;
    router.replace("/login?next=" + encodeURIComponent(target));
  }, [account, loggingOut, mounted, pathname, router]);

  React.useEffect(() => {
    if (pathname === "/signed-out") setLoggingOut(false);
  }, [pathname]);

  React.useEffect(() => {
    setGlobalSearch("");
    setMobileNavOpen(false);
  }, [pathname]);

  React.useEffect(() => onScreenSearch(setGlobalSearch), []);

  function toggleNavigation() {
    if (window.matchMedia("(max-width: 1023px)").matches) setMobileNavOpen((open) => !open);
    else setCollapsed((current) => !current);
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    let confirmedByServer = false;
    try {
      await logoutAccount().unwrap();
      confirmedByServer = true;
    } catch {
      // Clear this device's session even when server logout cannot be confirmed.
    } finally {
      dispatch(clearSession());
      dispatch(baseApi.util.resetApiState());
    }
    router.replace(confirmedByServer ? "/signed-out" : "/signed-out?server=unconfirmed");
  }

  if (!mounted) {
    return <AppLoadingScreen mode="startup" />;
  }
  if (PUBLIC_ROUTES.has(pathname)) return children;
  if (!account || loggingOut) {
    return <AppLoadingScreen mode={loggingOut ? "logout" : "session"} />;
  }

  const sidebar = (
    <Sidebar
      collapsed={collapsed}
      onCollapse={toggleNavigation}
      header={
        <CompanySwitcher
          collapsed={collapsed}
          company={company}
          companies={company ? [company] : []}
          onSelect={(company) => dispatch(setActiveCompany(company.id))}
        />
      }
    >
      {NAV.map((group) => (
        <React.Fragment key={group.section}>
          {!collapsed && (
            <SidebarSectionLabel>{group.section}</SidebarSectionLabel>
          )}
          {group.items.map((item, index) => (
            <SidebarNavItem
              key={item.id + index}
              collapsed={collapsed}
              icon={item.icon}
              label={item.label}
              active={item.id === activeId}
              href={"/" + item.id}
              badge={item.id === "messages" && unreadMessages ? <CountBadge count={unreadMessages} tone="blue" /> : undefined}
            />
          ))}
        </React.Fragment>
      ))}
    </Sidebar>
  );

  return (
    <AppShell
      sidebar={sidebar}
      mobileNavOpen={mobileNavOpen}
      onMobileNavClose={() => setMobileNavOpen(false)}
      topbar={
        <TopBar
          onMenu={toggleNavigation}
          notifications={unreadCount}
          searchPlaceholder={searchPlaceholder}
          searchValue={globalSearch}
          onSearch={(event) => {
            setGlobalSearch(event.target.value);
            window.dispatchEvent(
              new CustomEvent("trukkas:global-search", {
                detail: event.target.value,
              }),
            );
          }}
          searchResults={searchResults}
          searchLoading={searchLoading}
          searchUnavailable={searchUnavailable}
          onSearchSelect={(item) => router.push(item.to)}
          health={null}
          onNotifications={() => router.push("/notifications")}
          onViewProfile={() => router.push("/profile")}
          onFeedback={() => router.push("/support/feedback?send=1")}
          avatarSrc={account.photoUrl || undefined}
          onLogout={handleLogout}
          user={account.name || account.email || "Trukkas Company"}
          role={account.role}
        />
      }
    >
      <React.Suspense fallback={null}><JobNavigationObserver pathname={pathname} onChange={setRouteJobId} /></React.Suspense>
      <NotificationLiveUpdates />
      <ToastHost />
      <AssignmentDeadlineBanner skip={!account || loggingOut || PUBLIC_ROUTES.has(pathname)} currentJobId={routeJobId} />
      <AnnouncementBanner skip={!account || loggingOut} />
      {children}
    </AppShell>
  );
}
