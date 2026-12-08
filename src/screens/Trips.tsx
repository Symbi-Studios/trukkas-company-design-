// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
'use client';

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from '../router';
import {
  Avatar, Badge, Banner, Button, Card, DataBoard, DataTable, DatePicker, DrawerFacts, DrawerSection, EmptyState, Icon, IconButton, PageHeader,
  Pagination, ProgressBar, RouteStack, SearchField, Select, SideDrawer, Skeleton, SkeletonRow, StatCard, Tabs, ViewToggle, NotAvailable, isMissing, orNA, useTableView } from '../ds';
import { useGetCompanyTripsQuery } from '../store/features/trips/tripsApi';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { tripDetailHref } from '../domain/tripLinks';
import { jobDetailHref } from '../domain/jobLinks';
import { syncTopBarSearch } from '../pageSearch';
import { jobTitle } from '../domain/jobs';
import {
  TRIP_STAGES, TRIP_TABS, shortPlace, tripHealth, tripHealthTone,
} from '../domain/trips';
import { CargoThumb } from '../components/CargoThumb';
import styles from './Trips.module.css';
import { monthValue } from '../ds/components/forms/datePickerDates';
import { LoadError } from '../components/LoadError';

const matchesPhase = (trip, phase) => trip.phase === phase && (phase !== 'Upcoming' || trip.driverAssigned === true);

const BOARD_LANES = [
  { value: 'Needs driver', label: 'Needs Driver', tone: 'warning' },
  { value: 'Upcoming', label: 'Assigned', tone: 'info' },
  { value: 'Active', label: 'Active', tone: 'success' },
  { value: 'Completed', label: 'Completed', tone: 'neutral' },
  { value: 'Cancelled', label: 'Cancelled', tone: 'danger' },
  { value: 'Disputed', label: 'Disputed', tone: 'orange' },
];
const boardLane = (trip) => (trip.phase === 'Upcoming' && trip.driverAssigned === false ? 'Needs driver' : trip.phase);
const present = (value) => (isMissing(value) ? null : value);

function TripDrawer({ trip, onClose, onOpen, onOpenJob }) {
  const health = tripHealth(trip);
  const progress = typeof trip.progress === 'number' && Number.isFinite(trip.progress) ? trip.progress : null;
  return (
    <SideDrawer
      label="Trip details"
      eyebrow="Trip"
      onClose={onClose}
      title={trip.number}
      meta={<>{health && <Badge tone={tripHealthTone(health)} dot>{health}</Badge>}<span className="tk-meta">{trip.job?.number}</span></>}
      headerActions={<IconButton icon="maximize-2" label="Open full page" onClick={onOpen} />}
      footer={<div className="tk-drawer-footer-row">
        {trip.job?.id && <Button variant="outline" icon="briefcase" onClick={onOpenJob}>View Job</Button>}
        <Button iconRight="maximize-2" onClick={onOpen}>Open Full Page</Button>
      </div>}
    >
      <div className="tk-drawer-card"><RouteStack from={present(trip.job?.origin)} to={present(trip.job?.destination)} wrap /></div>
      {trip.phase === 'Active' && progress != null && (
        <DrawerSection title="Progress">
          <ProgressBar value={progress} max={100} caption={`${Math.round(progress)}% of the route covered`} />
        </DrawerSection>
      )}
      <DrawerSection title="Overview">
        <DrawerFacts items={[
          { label: 'Cargo', value: present(jobTitle(trip.job)), sub: present(trip.job?.cargoType) || undefined },
          { label: 'Distance', value: typeof trip.job?.distanceKm === 'number' ? `${trip.job.distanceKm.toLocaleString()} km` : null },
          { label: 'Pickup date', value: trip.pickupDate },
          { label: 'Delivery due', value: trip.deliveryDate },
          { label: 'Current location', value: typeof trip.currentLocation === 'string' ? trip.currentLocation : null, wide: true },
        ]} />
      </DrawerSection>
      <DrawerSection title="Truck and driver">
        {trip.driverAssigned === false ? (
          <div className="tk-drawer-note info"><Icon name="user-round" size={16} /><span>No driver has been assigned to this trip yet.</span></div>
        ) : (
          <DrawerFacts items={[
            { label: 'Truck', value: trip.truckPlate },
            { label: 'Driver', value: present(trip.driverName) && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Avatar name={trip.driverName} src={trip.driverPhoto || undefined} size={22} />{trip.driverName}</span> },
          ]} />
        )}
      </DrawerSection>
    </SideDrawer>
  );
}

export function Trips() {
  const navigate = useNavigate();
  const { currentData, error, isFetching } = useGetCompanyTripsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState('');
  const [stage, setStage] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [truck, setTruck] = useState('');
  const [driver, setDriver] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [view, setView] = useTableView('trips');
  const [hideEmpty, setHideEmpty] = useState(false);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    const onSearch = (event) => { setQuery(event.detail || ''); setPage(1); };
    window.addEventListener('trukkas:global-search', onSearch);
    return () => window.removeEventListener('trukkas:global-search', onSearch);
  }, []);

  const availableTrips = error ? undefined : currentData;
  const trips = useMemo(() => availableTrips ?? [], [availableTrips]);
  const needsDispatch = useMemo(() => availableTrips ? trips.map((trip) => trip.dispatch)
    .filter((dispatch) => dispatch && dispatch.remaining > 0) : null, [availableTrips, trips]);

  const phaseCount = (phase) => availableTrips && trips.every((trip) => trip.phase !== null && (phase !== 'Upcoming' || trip.phase !== 'Upcoming' || trip.driverAssigned !== null))
    ? trips.filter((trip) => matchesPhase(trip, phase)).length : '—';
  const counts = { all: availableTrips ? trips.length : '—', Upcoming: phaseCount('Upcoming'), Active: phaseCount('Active'), Completed: phaseCount('Completed'), Cancelled: phaseCount('Cancelled'), Disputed: phaseCount('Disputed') };
  const months = [...new Set(trips.map((t) => t.pickupMonth).filter(Boolean))];

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return trips
      .filter((t) => tab === 'all' || matchesPhase(t, tab))
      .filter((t) => (!month || t.pickupMonth === month) && (!stage || (stage === 'Delayed' ? t.delayed && t.phase === 'Active' : t.status === stage)))
      .filter((t) => (!truck || t.truckPlate === truck) && (!driver || t.driverName === driver))
      .filter((t) => !q || [t.number, t.job.number, t.id, t.jobId, t.truckPlate, t.driverName, t.job?.origin, t.job?.destination, jobTitle(t.job), t.job?.cargoType]
        .some((v) => String(v || '').toLowerCase().includes(q)));
  }, [trips, tab, month, stage, truck, driver, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const openTrip = (trip) => navigate(tripDetailHref(trip.id));
  const showTrip = (trip) => setOpenId(trip.id);
  const openRow = trips.find((trip) => trip.id === openId) ?? null;
  const metric = (value) => isFetching && !currentData ? <Skeleton width={65} height={28} /> : value;

  return (
    <div className={styles.page}>
      <PageHeader
        title="My Trips"
        description="Track and manage all your assigned trips in one place."
        actions={<Button icon="plus" onClick={() => navigate('/jobs')}>Find New Jobs</Button>}
      />

      <section className={styles.stats} aria-label="Trip summary">
        <StatCard icon="truck" label="Total Trips" value={metric(counts.all)} caption="All time" />
        <StatCard icon="circle-play" label="Assigned Trips" value={metric(counts.Upcoming)} caption="Awaiting pickup" />
        <StatCard icon="navigation" tint="green" label="Active Trips" value={metric(counts.Active)} caption="On the road" />
        <StatCard icon="circle-check" tint="navy" label="Completed Trips" value={metric(counts.Completed)} caption="Delivered" />
        <StatCard icon="circle-x" tint="red" label="Cancelled Trips" value={metric(counts.Cancelled)} caption="All time" />
      </section>

      {needsDispatch?.length > 0 && (
        <Banner
          tone="warning" icon="truck"
          title={`${needsDispatch.reduce((sum, row) => sum + row.remaining, 0)} truck(s) still to dispatch on won jobs`}
          action={<Button size="sm" variant="outline" onClick={() => navigate(jobDetailHref(needsDispatch[0].job.id))}>Dispatch Trucks</Button>}
        >
          {needsDispatch.map((row) => `${row.job.id} (${jobTitle(row.job)}): ${row.dispatched} of ${row.required} dispatched`).join(' · ')}
        </Banner>
      )}

      <Card pad="none" className={styles.listCard}>
        <div style={{ padding: '0 var(--tk-card-pad)' }}>
          <Tabs
            value={tab} onChange={(value) => { setTab(value); setPage(1); }}
            items={TRIP_TABS.map((t) => ({ ...t, count: counts[t.value] }))}
          />
        </div>
        <div className={styles.toolbar}>
          <SearchField placeholder="Search trips, job ID, route, cargo..." value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); syncTopBarSearch(e.target.value); }} />
          <DatePicker label="Date Range" mode="month" variant="filter" value={monthValue(month)}
            allowedMonths={months.map(monthValue).filter(Boolean)} placeholder="All Time" style={{ '--tk-date-height': '46px' }}
            onChange={(event) => { setMonth(months.find((label) => monthValue(label) === event.target.value) ?? ''); setPage(1); }} />
          <div className={styles.filterField}>
            <span id="trip-status-filter">Trip Status</span>
            <Select aria-labelledby="trip-status-filter" value={stage} placeholder="All Statuses" onChange={(e) => { setStage(e.target.value); setPage(1); }}
              options={['', ...TRIP_STAGES, 'Delayed', 'Cancelled'].map((s) => ({ value: s, label: s || 'All Statuses' }))} />
          </div>
          <Button variant="outline" icon="filter" onClick={() => setMoreOpen((v) => !v)} style={{ height: 46 }}>More Filters</Button>
          <ViewToggle value={view} onChange={setView} hideEmpty={hideEmpty} onHideEmptyChange={setHideEmpty} />
        </div>
        {moreOpen && (
          <div className={styles.moreFilters}>
            <Select label="Truck" value={truck} placeholder="All Trucks" options={[...new Set(trips.map((t) => t.truckPlate).filter((value) => value !== '—'))]} onChange={(e) => { setTruck(e.target.value); setPage(1); }} />
            <Select label="Driver" value={driver} placeholder="All Drivers" options={[...new Set(trips.map((t) => t.driverName).filter((value) => value !== '—'))]} onChange={(e) => { setDriver(e.target.value); setPage(1); }} />
            <Button variant="ghost" onClick={() => { setTruck(''); setDriver(''); setMonth(''); setStage(''); setQuery(''); setPage(1); syncTopBarSearch(''); }}>Clear filters</Button>
          </div>
        )}

        {isFetching && !currentData ? <SkeletonRow columns={7} /> : error ? <LoadError icon="route" what="trips" error={error} /> : !currentData ? <NotAvailable /> : pageRows.length === 0 ? (
          <div style={{ padding: 40 }}>
            <EmptyState icon="route" title="No trips match this view" description="Try another tab or clear your filters. Trips appear here once you dispatch trucks on a won job." action={<Button variant="outline" onClick={() => navigate('/jobs')}>Find Jobs</Button>} />
          </div>
        ) : view === 'board' ? (
          <div className={styles.tableShell}>
            <DataBoard
              rows={filtered}
              rowKey={(t) => t.id}
              selectedKey={openId}
              onRowClick={showTrip}
              hideEmpty={hideEmpty}
              emptyLabel="No trips"
              groupBy={boardLane}
              groups={BOARD_LANES}
              card={{
                title: (t) => present(jobTitle(t.job)) ?? t.number,
                subtitle: (t) => `${t.number} · ${t.job?.number ?? ''}`.replace(/ · $/, ''),
                route: (t) => ({ from: shortPlace(t.job?.origin), to: shortPlace(t.job?.destination) }),
                body: [
                  { icon: 'truck', value: (t) => present(t.truckPlate) },
                  { icon: 'user-round', value: (t) => present(t.driverName) },
                ],
                footer: [{ icon: 'calendar', value: (t) => present(t.pickupDate) }],
              }}
            />
          </div>
        ) : (
          <div className={styles.tableShell}>
            <DataTable
              rows={pageRows}
              rowKey={(t) => t.id}
              onRowClick={showTrip}
              tableLayout="fixed"
              columns={[
                {
                  key: 'id', header: 'Trip / Job ID', width: 176, render: (t) => (
                    <span className={styles.idCell}>
                      <CargoThumb category={t.job?.category} width={36} height={36} radius="var(--tk-r-sm)" />
                      <span><strong>{t.number}</strong><small>{t.job.number}</small></span>
                    </span>
                  ),
                },
                { key: 'route', header: 'Route', width: 144, render: (t) => <span className={styles.twoLine}><strong>{shortPlace(t.job?.origin)} → {shortPlace(t.job?.destination)}</strong>{typeof t.job?.distanceKm === 'number' && <small>{`${t.job.distanceKm.toLocaleString()} km`}</small>}</span> },
                { key: 'cargo', header: 'Cargo', render: (t) => <span className={styles.twoLine}><strong>{jobTitle(t.job)}</strong><small>{t.job?.cargoType}</small></span> },
                {
                  key: 'truck', header: 'Truck / Driver', width: 152, render: (t) => (
                    <span className={styles.twoLine}>
                      <strong>{t.truckPlate}</strong>
                      <span className={styles.driver}><Avatar name={t.driverName || '?'} size={18} />{t.driverName || 'Unassigned'}</span>
                    </span>
                  ),
                },
                { key: 'dates', header: 'Dates', width: 120, render: (t) => <span className={styles.twoLine}><span>{orNA(t.pickupDate)}</span>{t.deliveryDate && t.deliveryDate !== '—' && <small>→ {t.deliveryDate}</small>}</span> },
                { key: 'status', header: 'Status', width: 156, render: (t) => <Badge tone={tripHealthTone(tripHealth(t))} dot>{tripHealth(t)}</Badge> },
                {
                  key: 'actions', header: '', width: 88, align: 'center', render: (t) => (
                    <Button size="sm" variant="outline" aria-label={`View ${t.id}`} onClick={(e) => { e.stopPropagation(); openTrip(t); }}>View</Button>
                  ),
                },
              ]}
            />
          </div>
        )}
        {view === 'list' && <Pagination
          page={currentPage} pageCount={pageCount} pageSize={pageSize} total={availableTrips ? filtered.length : undefined}
          onPage={(p) => setPage(Math.max(1, Math.min(pageCount, p)))}
          onPageSize={(size) => { setPageSize(size); setPage(1); }}
        />}
      </Card>
      {openRow && <TripDrawer trip={openRow} onClose={() => setOpenId(null)} onOpen={() => openTrip(openRow)} onOpenJob={() => navigate(jobDetailHref(openRow.job.id))} />}
    </div>
  );
}
