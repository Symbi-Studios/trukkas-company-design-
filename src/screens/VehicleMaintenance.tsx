// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
'use client';

import { useRef, useState } from 'react';
import { Badge, Button, Card, DataTable, DonutChart, DropdownMenu, EmptyState, Icon, SearchField, Select, SkeletonRow, StatCard, Switch, orNA } from '../ds';
import { useFleetVehicle } from '../store/features/fleet/useFleetVehicle';
import { useGetFleetEligibilityQuery, useGetFleetMaintenanceQuery, useGetFleetRequirementsQuery, useUpdateFleetVehicleMutation } from '../store/features/fleet/fleetApi';
import { MAINTENANCE_STATUS_TONE } from '../store/features/fleet/fleetContracts';
import { RequirementList, TruckRestrictionBanner } from '../components/MaintenanceCompliance';
import { MaintenanceModal } from '../components/MaintenanceModal';
import { MaintenanceActionModal, MaintenanceExportButton } from '../components/MaintenanceActions';
import { MaintenanceReports } from '../components/MaintenanceReports';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { useToast } from '../components/Toast';
import { formatNaira } from '../mock/format';
import { VehicleDetailFrame } from './VehicleDetailFrame';
import { LoadError } from '../components/LoadError';

const STATUS_TONE = MAINTENANCE_STATUS_TONE;
const STATUS_OPTIONS = ['All Status', 'Overdue', 'Awaiting Approval', 'Scheduled', 'In Progress', 'Awaiting Verification', 'Completed', 'Verified', 'Declined', 'Cancelled'];

export function VehicleMaintenance() {
  const { truck, isLoading: truckLoading } = useFleetVehicle();
  const { currentData: maintenanceData, error, isLoading } = useGetFleetMaintenanceQuery(truck?.id, { skip: !truck, refetchOnMountOrArgChange: true });
  const records = error ? undefined : maintenanceData?.records;
  const { currentData: eligibility } = useGetFleetEligibilityQuery(undefined, { skip: !truck, refetchOnMountOrArgChange: true });
  const requirementsQuery = useGetFleetRequirementsQuery(truck?.id, { skip: !truck, refetchOnMountOrArgChange: true });
  const [requirement, setRequirement] = useState(null);
  const [updateVehicle, { isLoading: savingReminders }] = useUpdateFleetVehicleMutation();
  const updatingReminders = useRef(false);
  const [action, setAction] = useState(null);
  const [reportRecord, setReportRecord] = useState(null);
  const showToast = useToast();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All Status');
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [rowMenu, setRowMenu] = useState(null);

  const filtered = (records ?? []).filter((r) =>
    (statusFilter === 'All Status' || r.status === statusFilter)
    && (!query || [r.reference, r.serviceType, r.description].some((v) => String(v || '').toLowerCase().includes(query.toLowerCase()))));

  if (!truck) return <VehicleDetailFrame tab="maintenance" title="Vehicle not found"><EmptyState icon="wrench" title="Not found" /></VehicleDetailFrame>;

  const knownStatuses = records && records.every((record) => record.status !== '—');
  const completed = knownStatuses ? records.filter((r) => ['Completed', 'Verified'].includes(r.status)).length : null;
  const upcoming = knownStatuses ? records.filter((r) => ['Scheduled', 'Awaiting Approval', 'In Progress', 'Awaiting Verification'].includes(r.status)).length : null;
  const overdue = knownStatuses ? records.filter((r) => r.status === 'Overdue').length : null;
  const totalCost = error ? null : maintenanceData?.completedCost ?? null;
  const next = error ? null : maintenanceData?.nextDue;
  const money = (value) => typeof value === 'number' && Number.isFinite(value) ? formatNaira(value) : '—';
  const percent = (value) => value === null ? '—' : `${records.length ? Math.round(value / records.length * 100) : 0}%`;
  const donutData = [
    { label: 'Completed', value: completed, color: 'var(--tk-success)' },
    { label: 'Open', value: upcoming, color: 'var(--tk-warning)' },
    { label: 'Overdue', value: overdue, color: 'var(--tk-danger)' },
  ];

  return (
    <VehicleDetailFrame
      tab="maintenance"
      title="Truck Maintenance"
      description="View and manage maintenance records, schedule services, and track costs for this truck."
      primaryAction={<><MaintenanceExportButton truckId={truck.id} search={query} status={statusFilter} disabled={!records} onToast={showToast} /><Button icon="plus" onClick={() => setScheduleOpen(true)}>Request Maintenance</Button></>}
      rail={
        <>
          <Card style={{ display: 'grid', gap: 4 }}>
            <h3 className="tk-title" style={{ margin: 0, fontSize: 14 }}>Trukkas Requirements</h3>
            <span className="tk-meta">Set by Trukkas maintenance rules for this truck.</span>
            {!requirementsQuery.isLoading && <RequirementList compact showTruck={false} requirements={requirementsQuery.error ? undefined : requirementsQuery.currentData} error={requirementsQuery.error} onSchedule={(req) => { setRequirement(req); setScheduleOpen(true); }} />}
          </Card>
          <Card style={{ display: 'grid', gap: 12 }}>
            <h3 className="tk-title" style={{ margin: 0, fontSize: 14 }}>Maintenance Status</h3>
            <div style={{ display: 'grid', justifyItems: 'center', gap: 10 }}>
              <DonutChart size={130} thickness={16} data={records && donutData.every((item) => item.value !== null) && donutData.reduce((sum, item) => sum + item.value, 0) === records.length ? donutData : []} centerValue={records?.length} centerLabel="Services" />
              <div style={{ display: 'grid', gap: 6, width: '100%' }}>
                {donutData.map((d) => (
                  <div key={d.label} style={{ display: 'flex', alignItems: 'center', gap: 8, font: '400 13px/18px var(--tk-font-sans)' }}>
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: d.color }} /><span style={{ flex: 1, color: 'var(--tk-ink-500)' }}>{d.label}</span><strong>{orNA(d.value)}</strong>
                  </div>
                ))}
              </div>
            </div>
          </Card>
          {next && (
            <Card style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <span style={{ width: 34, height: 34, borderRadius: 'var(--tk-r-sm)', background: 'var(--tk-surface-sunk)', color: 'var(--tk-ink-500)', boxShadow: 'inset 0 0 0 1px var(--tk-line)', display: 'grid', placeItems: 'center', flex: '0 0 auto' }}><Icon name="wrench" size={16} /></span>
              <span style={{ flex: 1 }}>
                <strong style={{ display: 'block', font: '600 13px/18px var(--tk-font-sans)' }}>{next.serviceType}</strong>
                <span className="tk-meta">{next.date}</span>
              </span>
              <Icon name="chevron-right" size={16} color="var(--tk-ink-300)" />
            </Card>
          )}
          {truck.notes && (
            <Card style={{ display: 'grid', gap: 6 }}>
              <h3 className="tk-title" style={{ margin: 0, fontSize: 14 }}>Recent Notes</h3>
              <p style={{ margin: 0, font: '400 13px/20px var(--tk-font-sans)', color: 'var(--tk-ink-500)' }}>{truck.notes}</p>
              <span className="tk-meta">{truck.notesAuthor} Fleet Manager · {truck.notesUpdated}</span>
            </Card>
          )}
          <Card style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <Icon name="bell" size={18} color="var(--tk-blue)" />
            <span style={{ flex: 1 }}>
              <strong style={{ display: 'block', font: '600 13px/18px var(--tk-font-sans)' }}>Optional Reminders</strong>
              <span className="tk-meta">Extra reminders for services you schedule. Alerts for mandatory Trukkas maintenance are always sent.</span>
              <Switch style={{ marginTop: 10 }} label="Enable Reminders" checked={truck.remindersEnabled}
                disabled={truck.remindersEnabled === null || savingReminders} onChange={async () => {
                  if (updatingReminders.current) return;
                  updatingReminders.current = true;
                  try { await updateVehicle({ id: truck.id, remindersEnabled: !truck.remindersEnabled }).unwrap(); }
                  catch (err) { showToast(getApiErrorMessage(err), 'error'); }
                  finally { updatingReminders.current = false; }
                }} />
            </span>
          </Card>
        </>
      }
    >
      <TruckRestrictionBanner view={eligibility?.[truck.id]} action={<Button size="sm" icon="wrench" onClick={() => setScheduleOpen(true)}>Schedule service</Button>} />
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, margin: '16px 0' }}>
        <StatCard loading={isLoading || truckLoading} icon="wrench" label="Total Services" value={records?.length} labelPosition="bottom" />
        <StatCard loading={isLoading || truckLoading} icon="circle-check" tint="green" label="Completed" value={completed} caption={percent(completed)} />
        <StatCard loading={isLoading || truckLoading} icon="clock-3" tint="amber" label="Open" value={upcoming} caption={percent(upcoming)} />
        <StatCard loading={isLoading || truckLoading} icon="triangle-alert" tint="red" label="Overdue" value={overdue} caption={percent(overdue)} />
        <StatCard loading={isLoading || truckLoading} icon="banknote" tint="blue" label="Total Maintenance Cost" value={money(totalCost)} caption="All time" />
      </section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h3 className="tk-title" style={{ margin: 0 }}>Maintenance Records</h3>
        <div style={{ display: 'flex', gap: 10 }}>
          <SearchField placeholder="Search maintenance records..." value={query} onChange={(e) => setQuery(e.target.value)} />
          <Select value={statusFilter} options={STATUS_OPTIONS} onChange={(e) => setStatusFilter(e.target.value)} style={{ width: 160 }} />
        </div>
      </div>
      {isLoading ? <SkeletonRow columns={6} /> : error ? <LoadError icon="wrench" what="maintenance records" error={error} /> : filtered.length === 0 ? (
        <EmptyState icon="wrench" title="No maintenance records" />
      ) : (
        <DataTable rows={filtered} rowKey={(m) => m.id} columns={[
          { key: 'date', header: 'Date', render: (m) => m.date },
          { key: 'serviceType', header: 'Service Type', render: (m) => m.serviceType },
          { key: 'description', header: 'Description', render: (m) => m.description },
          { key: 'odometer', header: 'Odometer', render: (m) => m.odometer === null ? '—' : `${m.odometer.toLocaleString()} km` },
          { key: 'cost', header: 'Cost (₦)', render: (m) => money(m.cost) },
          { key: 'status', header: 'Status', render: (m) => <span style={{ display: 'grid', gap: 2 }}><Badge tone={STATUS_TONE[m.status]}>{m.status}</Badge>{m.status === 'Declined' && m.rejectionReason && <span className="tk-meta">{m.rejectionReason}</span>}{m.returnReason && m.status === 'In Progress' && <span className="tk-meta" style={{ color: 'var(--tk-danger)' }}>Sent back: {m.returnReason}</span>}</span> },
          { key: 'nextDue', header: 'Next Due', render: (m) => m.nextDue || '—' },
          { key: 'actions', header: 'Actions', render: (m) => (
            <span style={{ position: 'relative' }}>
              <Button size="sm" variant="outline" icon="ellipsis" aria-label={`Actions for ${m.serviceType || 'maintenance record'}`} aria-haspopup="menu" aria-expanded={rowMenu === m.id} disabled={!!action} onClick={() => setRowMenu(rowMenu === m.id ? null : m.id)} />
              {rowMenu === m.id && (
                <span style={{ position: 'absolute', right: 0, top: 'calc(100% + 4px)', zIndex: 'var(--tk-z-dropdown)' }}>
                  <DropdownMenu width={190} label="Maintenance actions" onClose={() => setRowMenu(null)} items={[
                    { label: 'Reports', icon: 'file-text', onClick: () => { setRowMenu(null); setReportRecord(m); } },
                    ...(m.canStart ? [{ label: 'Start Maintenance', icon: 'circle-play', onClick: () => { setRowMenu(null); setAction({ kind: 'start', record: m }); } }] : []),
                    ...(m.canComplete ? [{ label: 'Record Completion', icon: 'clipboard-check', onClick: () => { setRowMenu(null); setAction({ kind: 'complete', record: m }); } }] : []),
                    { label: 'Edit Record', icon: 'pencil', onClick: () => {
                      setRowMenu(null);
                      if (!m.canEdit) { showToast('Only requested or scheduled maintenance can be edited.'); return; }
                      setEditingRecord(m); setScheduleOpen(true);
                    } },
                    ...(m.canCancel ? [{ divider: true }, { label: 'Cancel Maintenance', icon: 'ban', tone: 'danger', onClick: () => { setRowMenu(null); setAction({ kind: 'cancel', record: m }); } }] : []),
                  ]} />
                </span>
              )}
            </span>
          ) },
        ]} />
      )}
      {scheduleOpen && <MaintenanceModal key={`${editingRecord?.id ?? ''}-${requirement?.id ?? ''}`} open onClose={() => { setScheduleOpen(false); setEditingRecord(null); setRequirement(null); }} onDone={showToast} truckId={truck.id} record={editingRecord} requirement={requirement} />}
      {action && <MaintenanceActionModal key={action.kind + '-' + action.record.id} record={action.record} action={action.kind} onClose={() => setAction(null)} onDone={(message) => { setAction(null); showToast(message); }} />}
      {reportRecord && <MaintenanceReports record={reportRecord} onClose={() => setReportRecord(null)} />}
    </VehicleDetailFrame>
  );
}
