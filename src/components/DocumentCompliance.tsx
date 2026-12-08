// @ts-nocheck -- legacy module: complete TypeScript typing during migration.
import { useEffect, useRef, useState } from 'react';
import { Badge, Button, Icon, Modal, ProgressBar, SectionCard, Select, Tag, TextField, NotAvailable } from '../ds';
import { createDocument } from '../mock/api';
import { getApiErrorMessage } from '../store/api/getApiErrorMessage';
import { complianceFor, documentStatusTone, maskNumber } from '../domain/documents';
import { FileDrop } from './FileDrop';
import styles from './DocumentCompliance.module.css';

const STATUS_ICON = {
  success: ['circle-check', 'var(--tk-success)'],
  warning: ['clock-alert', 'var(--tk-warning)'],
  danger: ['circle-x', 'var(--tk-danger)'],
  info: ['hourglass', 'var(--tk-blue)'],
  neutral: ['circle-dashed', 'var(--tk-ink-300)'],
};

/** Requirement-by-requirement checklist for one owner (company, vehicle or driver). */
export function ComplianceChecklist({ title, description, requirements, docs, onUpload, onOpen, action, style, unavailable = false, unavailableTypes = [], compliance }) {
  const { rows, summary } = compliance ?? complianceFor(requirements, docs);
  const summaryUnavailable = unavailable || summary.complete === null || requirements.some((req) => req.required && unavailableTypes.includes(req.type));
  const pct = summary.requiredTotal ? Math.round((summary.requiredMet / summary.requiredTotal) * 100) : 100;
  return (
    <SectionCard
      title={title} description={description} style={style}
      action={action || (summaryUnavailable ? <NotAvailable /> : <Badge tone={summary.complete ? 'success' : 'warning'} dot>{summary.complete ? 'Compliant' : 'Action needed'}</Badge>)}
    >
      <ProgressBar
        value={summaryUnavailable ? 0 : pct} height={8} label="Required documents" caption={summaryUnavailable ? 'Not available' : `${summary.requiredMet} of ${summary.requiredTotal}`}
        color={summary.complete ? 'var(--tk-success)' : 'var(--tk-warning)'}
      />
      <ul className={styles.rows}>
        {rows.map(({ req, doc, status }) => {
          const tone = documentStatusTone(status);
          const [icon, color] = STATUS_ICON[tone] || STATUS_ICON.neutral;
          return (
            <li key={req.type}>
              <Icon name={icon} size={18} color={color} />
              <span className={styles.main}>
                <span className={styles.titleRow}>
                  <strong>{req.label}</strong>
                  <Tag tone={req.required ? 'blue' : 'neutral'}>{req.required ? 'Required' : 'Optional'}</Tag>
                </span>
                <small>
                  {doc
                    ? [doc.number && doc.number !== '—' && `${req.number || 'No.'}: ${doc.number}`, req.file !== false && doc.name, doc.expiryDate && doc.expiryDate !== '—' && `Expires ${doc.expiryDate}`, doc.uploadedOn && doc.uploadedOn !== '—' && `Uploaded ${doc.uploadedOn}`].filter(Boolean).join(' · ')
                    : req.hint || 'Not uploaded yet.'}
                </small>
              </span>
              {unavailable || unavailableTypes.includes(req.type) ? <NotAvailable /> : <Badge tone={tone}>{status}</Badge>}
              <span className={styles.actions}>
                {doc && onOpen && <Button size="sm" variant="outline" icon="eye" onClick={() => onOpen(doc)}>View</Button>}
                {onUpload && (
                  <Button size="sm" variant={doc ? 'outline' : 'secondary'} icon={doc ? 'refresh-cw' : 'upload'} onClick={() => onUpload(req)}>
                    {doc ? (status === 'Expired' || status === 'Expiring Soon' ? 'Renew' : 'Replace') : req.file === false ? 'Add' : 'Upload'}
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}

/** Upload (or replace) one compliance document for an owner. */
export function UploadDocumentModal({ open, onClose, ownerType, ownerId, ownerLabel, requirements, initialType, onDone, submitDocument }) {
  const [type, setType] = useState('');
  const [files, setFiles] = useState([]);
  const [number, setNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);

  // Reset only when the dialog opens, so a parent re-render (or a background
  // refetch that rebuilds `requirements`) never wipes what was typed or chosen.
  const latest = useRef({ initialType, requirements });
  latest.current = { initialType, requirements };
  useEffect(() => {
    if (!open) return;
    const { initialType: firstType, requirements: reqs } = latest.current;
    setType(firstType || reqs[0]?.type || '');
    setFiles([]); setNumber(''); setExpiry(''); setError('');
  }, [open]);

  const req = requirements.find((r) => r.type === type) || { type, label: type, file: true };
  const needsFile = req.file !== false;

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    setError('');
    if (needsFile && files.length === 0) { setError('Choose a file to upload.'); return; }
    if (req.number && !req.file && !number.trim()) { setError(`Enter the ${req.number}.`); return; }
    if (req.expires && !expiry) { setError('Enter the expiry date.'); return; }
    submitting.current = true; setBusy(true);
    try {
      const doc = await (submitDocument || createDocument)({
        ownerType, ownerId, type: req.type,
        name: needsFile ? files[0].name : `${req.label}${ownerLabel ? ` — ${ownerLabel}` : ''}`,
        fileSize: needsFile ? files[0].size : '—',
        url: needsFile ? files[0].url : undefined,
        number: number.trim() ? (req.sensitive && !submitDocument ? maskNumber(number) : number.trim()) : null,
        expiryDate: expiry || null,
        ...(submitDocument ? { file: files[0]?.file } : {}),
      });
      onDone?.(doc);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open} onClose={() => { if (!submitting.current) onClose(); }} width={520}
      title={`Upload ${req.label || 'Document'}`}
      description={ownerLabel ? `For ${ownerLabel}` : undefined}
      footer={<><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button form="upload-doc-form" type="submit" icon="upload" disabled={busy}>{busy ? 'Uploading…' : 'Submit for Review'}</Button></>}
    >
      <form id="upload-doc-form" onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
        <Select label="Document Type" disabled={busy} value={type} options={requirements.map((r) => ({ value: r.type, label: `${r.label}${r.required ? '' : ' (optional)'}` }))} onChange={(e) => setType(e.target.value)} />
        {req.hint && <span className="tk-meta" style={{ marginTop: -6 }}>{req.hint}</span>}
        {req.number && (
          <TextField
            label={req.number} disabled={busy} value={number} onChange={(e) => setNumber(e.target.value)} inputMode={req.sensitive ? 'numeric' : undefined}
            autoComplete="off"
            hint={req.sensitive ? 'Verified with the issuing authority. Only the last 4 digits are kept on file.' : undefined}
          />
        )}
        {needsFile && <FileDrop files={files} onChange={(nextFiles) => { if (!submitting.current) setFiles(nextFiles); }} accept={req.accept || 'application/pdf,image/*'} preview />}
        {req.expires && <TextField label="Expiry Date" type="date" required disabled={busy} value={expiry} onChange={(e) => setExpiry(e.target.value)} />}
        {error && <span style={{ color: 'var(--tk-danger)', font: '500 13px/18px var(--tk-font-sans)' }}>{error}</span>}
      </form>
    </Modal>
  );
}
