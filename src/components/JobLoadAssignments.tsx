// @ts-nocheck -- legacy screen types.
'use client';

import { useEffect, useRef, useState } from 'react';
import { Badge, Button, DataTable, EmptyState, Modal, NotAvailable, SectionCard, Select, SkeletonRow, useConfirm } from '../ds';
import { LoadError } from './LoadError';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { useGetCompanyAwardQuery, useGetAwardCandidatesQuery, useAssignAwardLoadMutation, useCancelAwardLoadMutation } from '../store/features/jobs/awardsApi';

const labels = { AWAITING_ASSIGNMENT: 'Awaiting assignment', DRIVER_REJECTED: 'Driver rejected', DRIVER_ASSIGNED: 'Waiting for driver', DRIVER_ACCEPTED: 'Driver accepted', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', CANCELLED: 'Cancelled' };

function AssignLoadModal({ awardId, item, onClose, onDone }) {
  const { currentData: candidates, error: loadError, isLoading } = useGetAwardCandidatesQuery({ awardId, loadId: item.id }, { refetchOnMountOrArgChange: true });
  const [assign] = useAssignAwardLoadMutation();
  const [driverId, setDriverId] = useState('');
  const [truckId, setTruckId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  async function save() {
    if (running.current) return;
    running.current = true; setBusy(true); setError('');
    try { await assign({ awardId, loadId: item.id, driverId, truckId }).unwrap(); onDone('Driver and truck assigned.'); }
    catch (err) { setError(getApiErrorMessage(err)); }
    finally { running.current = false; setBusy(false); }
  }
  return <Modal open title={`Assign ${item.label || 'load'}`} width={460} onClose={() => { if (!running.current) onClose(); }} footer={<><Button variant="outline" disabled={busy} onClick={onClose}>Back</Button><Button disabled={busy || isLoading || !!loadError || !driverId || !truckId} onClick={save}>{busy ? 'Saving…' : 'Assign'}</Button></>}>
    {isLoading ? <SkeletonRow variant="form" /> : loadError ? <LoadError error={loadError} what="eligible drivers and trucks" compact /> : <div style={{ display: 'grid', gap: 12 }}>
      <Select label="Driver" value={driverId} placeholder="Select a driver" disabled={busy} options={(candidates?.drivers ?? []).map((d) => ({ value: d.id, label: d.name ?? 'Not available' }))} onChange={(e) => setDriverId(e.target.value)} />
      <Select label="Truck" value={truckId} placeholder="Select a truck" disabled={busy} options={(candidates?.trucks ?? []).map((t) => ({ value: t.id, label: t.plate ?? 'Not available' }))} onChange={(e) => setTruckId(e.target.value)} />
    </div>}
    {error && <span role="alert" style={{ color: 'var(--tk-danger)' }}>{error}</span>}
  </Modal>;
}

export function JobLoadAssignments({ job, onToast }) {
  const { currentData: award, error, isLoading, refetch } = useGetCompanyAwardQuery(job.id, { pollingInterval: 30000, refetchOnMountOrArgChange: true });
  const [cancel] = useCancelAwardLoadMutation();
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const { confirm, dialog } = useConfirm();
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const deadline = award?.deadline ? Date.parse(award.deadline) : NaN;
  const seconds = Number.isFinite(deadline) ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
  async function remove(item) {
    setBusy(true);
    try { await cancel({ awardId: award.id, loadId: item.id }).unwrap(); onToast('Driver removed. Assign another driver to this load.'); }
    catch (err) { onToast(getApiErrorMessage(err), 'error'); }
    finally { setBusy(false); }
  }
  return <>
    <SectionCard title="Loads & Drivers" description={seconds === null ? undefined : `Assignment time remaining: ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`} pad="none">
      {isLoading ? <SkeletonRow columns={4} /> : error ? <LoadError error={error} what="award loads" onRetry={refetch} compact /> : !award ? <NotAvailable /> : !award.loads.length ? <EmptyState icon="container" title="No loads found" /> : <DataTable rows={award.loads} rowKey={(i) => i.id} columns={[
        { key: 'load', header: 'Load', render: (i) => i.label ?? <NotAvailable /> },
        { key: 'docs', header: 'Documents', render: (i) => { const docs = job.load?.find((load) => load.id === i.id)?.docs; return docs?.length ? <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>{docs.map(([name, state]) => <Badge key={name} tone="neutral">{name}: {state}</Badge>)}</span> : <NotAvailable />; } },
        { key: 'status', header: 'Status', render: (i) => <span><Badge tone={i.status === 'DRIVER_REJECTED' ? 'danger' : 'neutral'}>{labels[i.status] ?? i.status ?? <NotAvailable />}</Badge>{i.reason && <span className="tk-meta" style={{ display: 'block' }}>{i.reason}</span>}</span> },
        { key: 'driver', header: 'Driver · Truck', render: (i) => <span style={{ display: 'grid' }}><span>{i.driverName ?? <NotAvailable />}</span><span className="tk-meta">{i.plate ?? <NotAvailable />}</span></span> },
        { key: 'actions', header: 'Actions', render: (i) => <span style={{ display: 'flex', gap: 6 }}>{(i.actions.canAssign || i.actions.canReassign) && <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(i)}>{i.actions.canReassign ? 'Change' : 'Assign'}</Button>}{i.actions.canCancel && <Button size="sm" variant="outline" disabled={busy} onClick={() => confirm({ title: 'Remove this driver?', body: 'The load stays on this award and will need another driver. Escrow remains unchanged.', confirmLabel: 'Remove driver', onConfirm: () => remove(i) })}>Remove driver</Button>}</span> },
      ]} />}
    </SectionCard>
    {editing && <AssignLoadModal key={editing.id} awardId={award.id} item={editing} onClose={() => setEditing(null)} onDone={(message) => { setEditing(null); onToast(message); }} />}
    {dialog}
  </>;
}
