'use client';

import { useRef, useState } from 'react';
import { Button, EmptyState, Modal, NotAvailable, SkeletonRow } from '../ds';
import { FileDrop } from './FileDrop';
import { LoadError } from './LoadError';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { useGetFleetMaintenanceReportsQuery, useUploadFleetMaintenanceReportMutation } from '../store/features/fleet/fleetApi';

export function MaintenanceReports({ record, onClose }: { record: { id: string; reference: string; wireStatus: string }; onClose: () => void }) {
  const { currentData: reports, error, isLoading, refetch } = useGetFleetMaintenanceReportsQuery(record.id, { refetchOnMountOrArgChange: true });
  const [upload] = useUploadFleetMaintenanceReportMutation();
  const [files, setFiles] = useState<Array<{ file: File }>>([]);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const running = useRef(false);
  const canUpload = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED'].includes(record.wireStatus);

  async function submit() {
    if (running.current || !files[0]?.file || uncertain) return;
    running.current = true; setBusy(true); setFailure('');
    try {
      await upload({ id: record.id, file: files[0].file }).unwrap();
      setFiles([]);
    } catch (err) {
      const status = typeof err === 'object' && err !== null && 'status' in err ? err.status : null;
      if (typeof status !== 'number' || ![400, 401, 403, 404, 413].includes(status)) {
        setUncertain(true);
        setFailure('The upload could not be confirmed. Check the report list before trying again.');
        void refetch();
      } else setFailure(getApiErrorMessage(err));
    } finally { running.current = false; setBusy(false); }
  }

  return <Modal open title="Maintenance Reports" description={record.reference} width={560} onClose={() => { if (!running.current) onClose(); }}
    footer={<Button variant="outline" disabled={busy} onClick={onClose}>Close</Button>}>
    <div style={{ display: 'grid', gap: 16 }}>
      {isLoading ? <SkeletonRow columns={2} /> : error ? <LoadError error={error} what="maintenance reports" onRetry={refetch} compact /> : !reports?.length ? <EmptyState icon="file-text" title="No reports uploaded" /> : reports.map((report: { id: string; name: string | null; url: string | null; uploadedAt: string | null }) => (
        <div key={report.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
          <span><strong>{report.name ?? <NotAvailable />}</strong>{report.uploadedAt && <span className="tk-meta" style={{ display: 'block' }}>{report.uploadedAt}</span>}</span>
          {report.url ? <a href={report.url} target="_blank" rel="noopener noreferrer">Open</a> : <NotAvailable />}
        </div>
      ))}
      {canUpload && <>
        <FileDrop label="Add report" hint="PDF, JPG, PNG or WebP up to 10 MB" accept="application/pdf,image/jpeg,image/png,image/webp" files={files} onChange={(next) => { if (!running.current) { setFiles(next); setUncertain(false); setFailure(''); } }} />
        <Button disabled={busy || !files.length || uncertain} onClick={submit}>{busy ? 'Uploading…' : 'Upload report'}</Button>
      </>}
      {failure && <span role="alert" style={{ color: 'var(--tk-danger)' }}>{failure}</span>}
    </div>
  </Modal>;
}
