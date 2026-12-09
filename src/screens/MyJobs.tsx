// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from '../router';
import {
  Badge, Button, Card, DataBoard, DataTable, DrawerFacts, DrawerSection, EmptyState, IconButton, PageHeader, Pagination, ProgressBar, RouteStack, SearchField, Select, SideDrawer,
  Skeleton, SkeletonRow, StatCard, Tabs, ValueLoading, isMissing, ViewToggle, NotAvailable, orNA, useTableView } from '../ds';
import { useGetMyJobsQuery, useGetJobEarningsQuery, useGetMyJobLifetimeEarningsQuery, useGetJobReviewQuery } from '../store/features/jobs/jobsApi';
import { receiptView } from '../store/features/jobs/jobContracts';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { jobDetailHref } from '../domain/jobLinks';
import { syncTopBarSearch } from '../pageSearch';
import { jobStatusTone, jobTitle } from '../domain/jobs';
import { shortPlace } from '../domain/trips';
import { formatNaira } from '../mock/format';
import { CargoThumb } from '../components/CargoThumb';
import { AssignmentCountdown } from '../components/AssignmentCountdown';
import { ReceiptModal } from '../components/Receipt';
import { Stars, posterFor } from './Jobs';
import styles from './MyJobs.module.css';
import { LoadError } from '../components/LoadError';
import { fraction, when } from '../domain/text';

const NEEDS_DRIVERS = 'needs-drivers';
const TABS = [
  { value: 'all', label: 'All Jobs' },
  { value: NEEDS_DRIVERS, label: 'Needs Drivers' },
  { value: 'Quoted', label: 'Open Bids' },
  { value: 'In Progress', label: 'Active' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Cancelled', label: 'Cancelled' },
];

const time = (date) => new Date(date).getTime() || 0;
const money = (n) => typeof n === 'number' && Number.isFinite(n) ? formatNaira(n) : '—';

const statusLabel = (status) => (status === 'Quoted' ? 'Bid Placed' : status);
const inTab = (job, tab) => tab === 'all' || (tab === NEEDS_DRIVERS ? job.awaitingAssignment : job.status === tab);
/** Won jobs waiting for drivers first, soonest deadline first: they're the ones that can be lost. */
const urgency = (job) => (job.awaitingAssignment ? job.assignmentDeadline ?? Number.MAX_SAFE_INTEGER : Infinity);
const BOARD_LANES = [
  { value: 'Quoted', label: 'Bid Placed' },
  { value: 'In Progress', label: 'In Progress' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Cancelled', label: 'Cancelled' },
].map((lane) => ({ ...lane, tone: jobStatusTone(lane.value) }));

/** Amount released to the company so far: a shimmer while it loads, Not available if it can't be read. */
function useReleased(job) {
  const { currentData, error, isFetching } = useGetJobEarningsQuery(job, { skip: job.status === 'Quoted' });
  if (job.status === 'Quoted') return null;
  if (!currentData && isFetching) return <ValueLoading width={72} />;
  const released = error ? undefined : currentData?.released;
  return typeof released === 'number' && Number.isFinite(released) ? formatNaira(released) : <NotAvailable />;
}

function JobValue({ job }) {
  const released = useReleased(job);
  return <span className={styles.twoLine}><strong>{orNA(money(job.contractValue))}</strong><small>{job.status === 'Quoted' ? 'Your bid' : <>{released} earned</>}</small></span>;
}

function trucksLine(job, dispatch) {
  if (job.status === 'Quoted') return job.trucksRequired == null ? null : `${job.trucksRequired} requested`;
  return when(fraction(dispatch?.completed, dispatch?.required), (f) => `${f} delivered`);
}

function JobDrawer({ row, onClose, onOpen, onReceipt }) {
  const { job, dispatch } = row;
  const released = useReleased(job);
  const forwarder = posterFor(job).name;
  return (
    <SideDrawer
      label="Job details"
      eyebrow="Job"
      onClose={onClose}
      title={jobTitle(job)}
      meta={<>{job.awaitingAssignment ? <AssignmentCountdown deadline={job.assignmentDeadline} /> : <Badge tone={jobStatusTone(job.status)} dot>{statusLabel(job.status)}</Badge>}<span className="tk-meta">{job.number}</span></>}
      headerActions={<IconButton icon="maximize-2" label="Open full page" onClick={onOpen} />}
      footer={<div className="tk-drawer-footer-row">
        {job.status === 'Completed' && <Button variant="outline" icon="receipt" onClick={onReceipt}>Earnings Receipt</Button>}
        <Button iconRight="maximize-2" onClick={onOpen}>Open Full Page</Button>
      </div>}
    >
      <div className="tk-drawer-card"><RouteStack from={job.pickupPlace || job.origin} to={job.deliveryAddress || job.destination} wrap /></div>
      <DrawerSection title="Overview">
        <DrawerFacts items={[
          { label: 'Forwarder', value: forwarder },
          { label: 'Cargo', value: job.cargoType, sub: job.equipment || undefined },
          { label: 'Job type', value: job.jobType },
          { label: 'Pickup date', value: job.pickupDate },
          { label: job.status === 'Quoted' ? 'Your bid' : 'Contract value', value: money(job.contractValue) },
          { label: 'Earned so far', value: job.status === 'Quoted' ? 'Bid pending' : released },
          { label: 'Trucks', value: trucksLine(job, dispatch), sub: job.status !== 'Quoted' && dispatch?.remaining > 0 ? `${dispatch.remaining} still ${job.awaitingAssignment ? (dispatch.remaining === 1 ? 'needs a driver' : 'need a driver') : 'to dispatch'}` : undefined },
          { label: 'Distance', value: typeof job.distanceKm === 'number' ? `${job.distanceKm.toLocaleString()} km` : null },
        ]} />
      </DrawerSection>
      {job.status === 'Completed' && (
        <DrawerSection title="Forwarder review"><JobReviewStars id={job.id} /></DrawerSection>
      )}
    </SideDrawer>
  );
}

function JobReviewStars({ id }) {
  const { currentData: data, error } = useGetJobReviewQuery(id);
  return !error && data?.review ? <Stars rating={data.review.rating} /> : <NotAvailable />;
}

function JobReceipt({ job, onClose }) {
  const company = useSelector((state) => state.auth.account);
  const { currentData: data, error, isFetching, refetch } = useGetJobEarningsQuery(job);
  const receipt = receiptView(job, data, company);
  return <ReceiptModal receipt={receipt} open onClose={onClose} title="Job Earnings Statement" description={job.number}
    loading={isFetching} error={error ? getApiErrorMessage(error) : undefined} onRetry={refetch} />;
}

/**
 * Every job the company has engaged with — open bids, won jobs in progress, and
 * past (completed / cancelled) jobs — with dispatch progress and earnings.
 * Open marketplace requests we haven't bid on live in Find Jobs instead.
 */
export function MyJobs() {
  const navigate = useNavigate();
  const { currentData: loadedJobs, error, isLoading } = useGetMyJobsQuery(undefined, { refetchOnMountOrArgChange: true });
  const { currentData: loadedLifetime, error: lifetimeError, isFetching: lifetimeFetching } = useGetMyJobLifetimeEarningsQuery(undefined, { refetchOnMountOrArgChange: true });
  const lifetimeLoading = lifetimeFetching && !loadedLifetime;
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [forwarder, setForwarder] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [receipt, setReceipt] = useState(null);
  const [view, setView] = useTableView('my-jobs');
  const [hideEmpty, setHideEmpty] = useState(false);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    const onSearch = (event) => { setQuery(event.detail || ''); setPage(1); };
    window.addEventListener('trukkas:global-search', onSearch);
    return () => window.removeEventListener('trukkas:global-search', onSearch);
  }, []);

  const jobs = error ? undefined : loadedJobs;
  // Still on its way → shimmer; finished without a value → Not available.
  const metric = (value) => (isLoading ? <Skeleton width={65} height={28} /> : value);
  const lifetime = lifetimeError ? undefined : loadedLifetime;
  const rows = useMemo(() => (jobs ?? [])
    .filter((job) => job.status !== 'Pending')
    .map((job) => {
      return { job, trips: [], dispatch: job.dispatch };
    })
    .sort((a, b) => urgency(a.job) - urgency(b.job) || time(b.job.pickupDate) - time(a.job.pickupDate)), [jobs]);

  const count = (status) => rows.some((row) => row.job.status === '—') ? '—' : rows.filter((r) => r.job.status === status).length;
  const counts = Object.fromEntries(['all', 'Quoted', 'In Progress', 'Completed', 'Cancelled'].map((status) => [status, jobs ? status === 'all' ? rows.length : count(status) : '—']));
  counts[NEEDS_DRIVERS] = jobs ? rows.filter((r) => r.job.awaitingAssignment).length : 0;
  // The Needs Drivers tab only shows while a job is waiting (or while it's the open tab).
  const tabs = TABS.filter((t) => t.value !== NEEDS_DRIVERS || counts[NEEDS_DRIVERS] > 0 || tab === NEEDS_DRIVERS);
  const forwarders = [...new Set(rows.map((r) => posterFor(r.job).name).filter((name) => name !== '—'))].sort();

  const filtered = rows
    .filter((r) => inTab(r.job, tab))
    .filter((r) => !forwarder || posterFor(r.job).name === forwarder)
    .filter((r) => !query || [r.job.id, r.job.number, jobTitle(r.job), r.job.origin, r.job.destination, r.job.cargoType, posterFor(r.job).name]
      .some((v) => String(v).toLowerCase().includes(query.toLowerCase())));
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function openReceipt(r) {
    setReceipt(r.job);
  }
  const openRow = rows.find((r) => r.job.id === openId) ?? null;
  const showRow = (r) => setOpenId(r.job.id);

  return (
    <div className={styles.page}>
      <PageHeader
        title="My Jobs"
        description="Every job you've bid on, won or completed, with its trips, dispatch progress and earnings."
        actions={<Button icon="search" onClick={() => navigate('/jobs')}>Find New Jobs</Button>}
      />

      <section className={styles.stats} aria-label="Job summary">
        <StatCard icon="briefcase" label="Total Jobs" value={metric(counts.all)} caption="Bids, active and past" />
        <StatCard icon="send" tint="purple" label="Open Bids" value={metric(counts.Quoted)} caption="Awaiting forwarder" />
        <StatCard icon="route" tint="blue" label="Active Jobs" value={metric(counts['In Progress'])} caption="Trips running" />
        <StatCard icon="circle-check" tint="green" label="Completed Jobs" value={metric(counts.Completed)} caption="All trucks delivered" />
        <StatCard icon="banknote" tint="teal" label="Net Earnings" value={lifetimeLoading ? <Skeleton width={96} height={28} /> : money(lifetime?.netEarned)} caption={lifetimeLoading || isMissing(money(lifetime?.unpaidEarnings)) ? undefined : `${money(lifetime?.unpaidEarnings)} not yet paid out`} />
      </section>

      <Card pad="none" className={styles.listCard}>
        <div style={{ padding: '0 var(--tk-card-pad)' }}>
          <Tabs value={tab} onChange={(v) => { setTab(v); setPage(1); }} items={tabs.map((t) => ({ ...t, count: counts[t.value] }))} />
        </div>
        <div className={styles.toolbar}>
          <SearchField placeholder="Search by job ID, trip ID, route, cargo, forwarder..." value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); syncTopBarSearch(e.target.value); }} />
          <Select value={forwarder} placeholder="All Forwarders" options={forwarders} onChange={(e) => { setForwarder(e.target.value); setPage(1); }} />
          {(forwarder || query) && <Button variant="ghost" onClick={() => { setForwarder(''); setQuery(''); setPage(1); syncTopBarSearch(''); }}>Clear</Button>}
          <ViewToggle value={view} onChange={setView} hideEmpty={hideEmpty} onHideEmptyChange={setHideEmpty} />
        </div>
        {isLoading ? <SkeletonRow columns={5} /> : error ? <LoadError icon="briefcase" what="jobs" error={error} /> : pageRows.length === 0 ? (
          <EmptyState icon="briefcase" title="No jobs in this view" description="Jobs appear here once you place a bid in Find Jobs." action={<Button variant="outline" onClick={() => navigate('/jobs')}>Find Jobs</Button>} />
        ) : view === 'board' ? (
          <div className={styles.tableShell}>
            <DataBoard
              rows={filtered}
              rowKey={(r) => r.job.id}
              selectedKey={openId}
              onRowClick={showRow}
              hideEmpty={hideEmpty}
              emptyLabel="No jobs"
              groupBy={(r) => r.job.status}
              groups={BOARD_LANES}
              card={{
                title: ({ job }) => jobTitle(job),
                subtitle: ({ job }) => job.number,
                value: ({ job }) => money(job.contractValue),
                route: ({ job }) => ({ from: shortPlace(job.origin), to: shortPlace(job.destination) }),
                body: [
                  { icon: 'building-2', value: ({ job }) => posterFor(job).name },
                  { icon: 'calendar', value: ({ job }) => job.pickupDate },
                ],
                footer: [{ icon: 'truck', value: ({ job, dispatch }) => trucksLine(job, dispatch) }],
              }}
            />
          </div>
        ) : (
          <div className={styles.tableShell}>
            <DataTable
              rows={pageRows}
              rowKey={(r) => r.job.id}
              onRowClick={showRow}
              tableLayout="fixed"
              columns={[
                {
                  key: 'job', header: 'Job', width: 230, render: ({ job }) => (
                    <span className={styles.jobCell}>
                      <CargoThumb category={job.category} width={40} height={40} radius="var(--tk-r-sm)" />
                      <span><strong>{jobTitle(job)}</strong><small>{job.number}</small></span>
                    </span>
                  ),
                },
                { key: 'route', header: 'Route', width: 150, render: ({ job }) => <span className={styles.twoLine}><strong>{shortPlace(job.origin)} → {shortPlace(job.destination)}</strong><small>{job.pickupDate}</small></span> },
                { key: 'forwarder', header: 'Forwarder', width: 150, render: ({ job }) => posterFor(job).name },
                {
                  key: 'trucks', header: 'Trucks', width: 130, render: ({ job, dispatch }) => (job.status === 'Quoted' ? (job.trucksRequired == null ? <NotAvailable /> : <span className="tk-meta">{job.trucksRequired} requested</span>) : (
                    <ProgressBar value={dispatch.completed ?? 0} max={dispatch.required} caption={when(fraction(dispatch.completed, dispatch.required, '/'), (f) => `${f} delivered`) ?? 'Delivered count not available'} color={dispatch.completed === dispatch.required ? 'var(--tk-success)' : 'var(--tk-blue)'} />
                  )),
                },
                {
                  key: 'value', header: 'Value', width: 130, render: ({ job }) => <JobValue job={job} />,
                },
                {
                  key: 'status', header: 'Status', width: 120, render: ({ job }) => {
                    return (
                      <span className={styles.twoLine} style={{ justifyItems: 'start', gap: 4 }}>
                        {job.awaitingAssignment ? <AssignmentCountdown deadline={job.assignmentDeadline} /> : <Badge tone={jobStatusTone(job.status)} dot>{statusLabel(job.status)}</Badge>}
                        {job.status === 'Completed' && <JobReviewStars id={job.id} />}
                      </span>
                    );
                  },
                },
                {
                  key: 'actions', header: '', width: 84, align: 'right', render: (r) => (
                    <span className={styles.actions} onKeyDown={(e) => e.stopPropagation()}>
                      {r.job.status === 'Completed' && <IconButton icon="receipt" tone="outline" size={30} label={`Earnings receipt for ${r.job.id}`} onClick={(e) => { e.stopPropagation(); openReceipt(r); }} />}
                      <IconButton icon="chevron-right" size={30} label={`Open ${r.job.id}`} onClick={(e) => { e.stopPropagation(); navigate(jobDetailHref(r.job.id)); }} />
                    </span>
                  ),
                },
              ]}
            />
          </div>
        )}
        {view === 'list' && <Pagination
          page={currentPage} pageCount={pageCount} pageSize={pageSize} total={jobs ? filtered.length : undefined}
          onPage={(p) => setPage(Math.max(1, Math.min(pageCount, p)))}
          onPageSize={(size) => { setPageSize(size); setPage(1); }}
        />}
      </Card>
      {openRow && <JobDrawer row={openRow} onClose={() => setOpenId(null)} onOpen={() => navigate(jobDetailHref(openRow.job.id))} onReceipt={() => openReceipt(openRow)} />}
      {receipt && <JobReceipt job={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
