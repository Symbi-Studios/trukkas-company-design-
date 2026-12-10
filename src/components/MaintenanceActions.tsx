'use client';

import { useId, useRef, useState } from 'react';
import { Button, Modal, Textarea, TextField } from '../ds';
import { FileDrop } from './FileDrop';
import styles from './MaintenanceModal.module.css';
import {
  useCancelFleetMaintenanceMutation, useSubmitFleetMaintenanceCompletionMutation,
  useLazyExportFleetMaintenanceQuery, useStartFleetMaintenanceMutation, useUploadFleetMaintenanceReportMutation,
} from '../store/features/fleet/fleetApi';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';

const ACTIONS = {
  start: { title: 'Start Maintenance', submit: 'Start Maintenance', busy: 'Starting…', icon: 'circle-play', message: 'Maintenance started.' },
  complete: { title: 'Record Completed Service', submit: 'Record Completion', busy: 'Submitting…', icon: 'send', message: 'Maintenance completion recorded.' },
  cancel: { title: 'Cancel Maintenance', submit: 'Cancel Maintenance', busy: 'Cancelling…', icon: 'ban', message: 'Maintenance cancelled.' },
};

export function MaintenanceActionModal({ record, action, onClose, onDone }: { record: { id: string; truckId: string; reference: string; truckPlate: string; serviceCenter?: string | null } | null; action: keyof typeof ACTIONS; onClose: () => void; onDone: (message: string) => void }) {
  const formId = useId();
  const today = new Date().toISOString().slice(0, 10);
  const [draft, setDraft] = useState({ completedAt: today, actualCost: '', odometerKm: '', workshop: record?.serviceCenter ?? '', workPerformed: '', nextDueKm: '', nextDueDate: '', invoice: [] as Array<{ file: File }>, reason: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const uploadedFile = useRef<File | null>(null);
  const uncertainFile = useRef<File | null>(null);
  const [start] = useStartFleetMaintenanceMutation();
  const [complete] = useSubmitFleetMaintenanceCompletionMutation();
  const [uploadReport] = useUploadFleetMaintenanceReportMutation();
  const [cancel] = useCancelFleetMaintenanceMutation();
  const config = ACTIONS[action];
  const set = (key: string) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft((value) => ({ ...value, [key]: event.target.value }));
  const close = () => { if (!submitting.current) onClose(); };

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !config || !record) return;
    submitting.current = true; setBusy(true); setError('');
    const identity = { id: record.id, truckId: record.truckId };
    try {
      if (action === 'start') await start(identity).unwrap();
      else if (action === 'complete') {
        const file = draft.invoice[0]?.file;
        if (file && uncertainFile.current === file) throw new Error('The upload could not be confirmed. Check the maintenance record before trying again.');
        if (file && uploadedFile.current !== file) {
          try { await uploadReport({ id: record.id, file }).unwrap(); uploadedFile.current = file; }
          catch (err) {
            const status = typeof err === 'object' && err !== null && 'status' in err ? err.status : null;
            if (typeof status !== 'number' || ![400, 401, 403, 404, 413].includes(status)) uncertainFile.current = file;
            throw err;
          }
        }
        await complete({ ...identity, ...draft }).unwrap();
        onDone(config.message);
        return;
      }
      else await cancel({ ...identity, reason: draft.reason }).unwrap();
      onDone(config.message);
    } catch (err) { setError(getApiErrorMessage(err)); }
    finally { submitting.current = false; setBusy(false); }
  }

  if (!record || !config) return null;
  return (
    <Modal open title={config.title} description={record.reference + ' · ' + record.truckPlate} width={action === 'complete' ? 620 : 520} onClose={close}
      footer={<><Button variant="outline" disabled={busy} onClick={close}>Back</Button><Button form={formId} type="submit" variant={action === 'cancel' ? 'danger' : 'primary'} icon={config.icon} disabled={busy || (action === 'complete' && (!draft.completedAt || !draft.odometerKm || !draft.actualCost || !draft.workshop.trim() || !draft.workPerformed.trim()))}>{busy ? config.busy : config.submit}</Button></>}>
      <form id={formId} onSubmit={submit} style={{ display: 'grid', gap: 16 }}>
        <p className="tk-meta" style={{ margin: 0 }}>{action === 'start'
          ? 'The truck is unavailable for new jobs while it is in the workshop, until the completed service is recorded.'
          : action === 'cancel' ? 'Cancel this maintenance request or scheduled service. A reason is optional.'
            : 'Record exactly what was done. The full history stays on the truck’s record.'}</p>
        {action === 'complete' && (
          <>
            <div className={styles.twoCol}>
              <TextField label="Date completed" required type="date" max={today} value={draft.completedAt} onChange={set('completedAt')} disabled={busy} />
              <TextField label="Odometer at service (km)" required type="number" min="0" step="any" value={draft.odometerKm} onChange={set('odometerKm')} disabled={busy} />
              <TextField label="Workshop / service provider" required maxLength={120} value={draft.workshop} onChange={set('workshop')} disabled={busy} />
              <TextField label="Service cost (₦)" required type="number" min="0" step="0.01" value={draft.actualCost} onChange={set('actualCost')} disabled={busy} hint="The final amount on the invoice." />
            </div>
            <Textarea label="Work performed" required rows={3} maxLength={2000} placeholder="Parts replaced, checks done, anything the next mechanic should know" value={draft.workPerformed} onChange={set('workPerformed')} disabled={busy} />
            <div className={styles.section}>
              <span className={styles.sectionTitle}>Next service due</span>
              <div className={styles.twoCol}>
                <TextField label="At odometer (km)" type="number" min="0" step="any" value={draft.nextDueKm} onChange={set('nextDueKm')} disabled={busy} hint="Leave blank to use the Trukkas rule." />
                <TextField label="Or by date" type="date" min={draft.completedAt || today} value={draft.nextDueDate} onChange={set('nextDueDate')} disabled={busy} />
              </div>
            </div>
            <FileDrop label="Invoice or service document (optional)" hint="PDF, JPG, PNG or WebP up to 10 MB" accept="application/pdf,image/jpeg,image/png,image/webp" files={draft.invoice} onChange={(files) => setDraft((value) => ({ ...value, invoice: files }))} />
          </>
        )}
        {action === 'cancel' && <Textarea label="Reason (optional)" rows={4} maxLength={500} value={draft.reason} onChange={set('reason')} disabled={busy} />}
        {error && <p role="alert" className="tk-meta" style={{ margin: 0, color: 'var(--tk-danger)' }}>{error}</p>}
      </form>
    </Modal>
  );
}

export function MaintenanceExportButton({ truckId, search = '', status, disabled, onToast }: { truckId?: string; search?: string; status?: string; disabled?: boolean; onToast: (message: string, tone?: 'success' | 'error' | 'info') => void }) {
  const [exportRecords, { isFetching }] = useLazyExportFleetMaintenanceQuery();
  const downloading = useRef(false);
  async function download() {
    if (downloading.current || disabled) return;
    downloading.current = true;
    try {
      const file = await exportRecords({ truckId, search, status }).unwrap();
      const url = URL.createObjectURL(new Blob([file.content], { type: 'text/csv;charset=utf-8' }));
      try {
        const link = document.createElement('a');
        link.href = url; link.download = truckId ? 'vehicle-maintenance.csv' : 'fleet-maintenance.csv';
        document.body.appendChild(link); link.click(); link.remove();
      } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
    } catch (err) { onToast(getApiErrorMessage(err), 'error'); }
    finally { downloading.current = false; }
  }
  return <Button variant="outline" icon="download" title="Export up to 5,000 records" disabled={disabled || isFetching} onClick={download}>{isFetching ? 'Exporting…' : 'Export CSV'}</Button>;
}
