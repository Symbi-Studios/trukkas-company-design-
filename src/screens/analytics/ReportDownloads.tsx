'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, DatePicker, Icon } from '../../ds';
import { getApiErrorMessage } from '../../store/api/getApiErrorMessage';
import { useExportCompanyCsvMutation, type ExportKind } from '../../store/features/analytics/analyticsApi';
import { Panel, Segmented, TextLink, lagosToday } from './analyticsShared';
import styles from './Analytics.module.css';

/* ---------- The reports on offer ---------- */

export interface Report {
  id: string;
  kind: ExportKind;
  paymentKind?: 'JOB_PAYMENT' | 'WITHDRAWAL';
  icon: string;
  title: string;
  detail: string;
  columns: string;
}

const MONEY: Report[] = [
  {
    id: 'job-payments', kind: 'earnings', icon: 'hand-coins', title: 'Job payments',
    detail: 'Every payment released from escrow to your wallet as trucks start, pick up and return.',
    columns: 'Date, reference, job, status, amount, fee, wallet balance after',
  },
  {
    id: 'withdrawals', kind: 'payouts', paymentKind: 'WITHDRAWAL', icon: 'landmark', title: 'Withdrawals to your bank',
    detail: 'Money you sent from your wallet to your bank, with the withdrawal fee and whether it arrived.',
    columns: 'Date, reference, status, amount, fee, wallet balance after',
  },
];

const OPERATIONS: Report[] = [
  {
    id: 'trips', kind: 'trips', icon: 'route', title: 'Trips',
    detail: 'Each trip your trucks made, with the truck, driver, route and how far along it is.',
    columns: 'Job, status, progress, forwarder, port, pickup, delivery, truck, driver, price, dates',
  },
  {
    id: 'jobs', kind: 'jobs', icon: 'briefcase', title: 'Jobs',
    detail: 'The jobs you won, with the agreed price and anything that needs your attention.',
    columns: 'Job, status, forwarder, port, pickup, delivery, price, needs driver, delayed, open issues',
  },
];

export const JOB_PAYMENTS = MONEY[0];

/* ---------- Date ranges ---------- */

type Preset = 'this-month' | 'last-month' | 'last-3' | 'this-year' | 'custom';
const PRESETS: { value: Preset; label: string }[] = [
  { value: 'this-month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'last-3', label: 'Last 3 months' },
  { value: 'this-year', label: 'This year' },
  { value: 'custom', label: 'Custom' },
];

const monthStart = (year: number, month: number) => {
  const date = new Date(Date.UTC(year, month - 1, 1));
  return date.toISOString().slice(0, 10);
};
const monthEnd = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

function presetRange(preset: Exclude<Preset, 'custom'>) {
  const today = lagosToday();
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
  if (preset === 'this-month') return { from: monthStart(year, month), to: today };
  if (preset === 'last-month') return { from: monthStart(year, month - 1), to: monthEnd(year, month - 1) };
  if (preset === 'last-3') return { from: monthStart(year, month - 2), to: today };
  return { from: `${year}-01-01`, to: today };
}

/** "1 – 8 December 2026", "3 November 2026 – 8 January 2027". */
export function rangeLabel(from: string, to: string) {
  const fmt = (iso: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(new Date(`${iso}T00:00:00Z`));
  if (from === to) return fmt(from, { day: 'numeric', month: 'long', year: 'numeric' });
  const sameYear = from.slice(0, 4) === to.slice(0, 4), sameMonth = sameYear && from.slice(5, 7) === to.slice(5, 7);
  const start = fmt(from, sameMonth ? { day: 'numeric' } : sameYear ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
  return `${start} – ${fmt(to, { day: 'numeric', month: 'long', year: 'numeric' })}`;
}

/** A whole calendar month is named by the month; anything else by its dates. */
export function reportFilename(report: Report, from: string, to: string) {
  const [year, month] = from.split('-').map(Number);
  const wholeMonth = from.endsWith('-01') && to === monthEnd(year, month);
  return `trukkas-${report.id}-${wholeMonth ? from.slice(0, 7) : `${from}-to-${to}`}.csv`;
}

/* ---------- Download state, shared with the monthly statement ---------- */

type Status = { state: 'busy' } | { state: 'done' } | { state: 'error'; message: string };

export function useReportDownload() {
  const [exportCsv] = useExportCompanyCsvMutation();
  const [status, setStatus] = useState<Record<string, Status>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

  async function download(key: string, report: Report, from: string, to: string) {
    clearTimeout(timers.current[key]);
    setStatus((current) => ({ ...current, [key]: { state: 'busy' } }));
    try {
      await exportCsv({ kind: report.kind, paymentKind: report.paymentKind, from, to, filename: reportFilename(report, from, to) }).unwrap();
      setStatus((current) => ({ ...current, [key]: { state: 'done' } }));
      timers.current[key] = setTimeout(() => setStatus(({ [key]: _done, ...rest }) => rest), 2500);
    } catch (error) {
      setStatus((current) => ({ ...current, [key]: { state: 'error', message: getApiErrorMessage(error) } }));
    }
  }
  return { status, download };
}

/* ---------- The section ---------- */

export function ReportDownloads({ onOpenTransactions }: { onOpenTransactions: () => void }) {
  const today = lagosToday();
  const [preset, setPreset] = useState<Preset>('this-month');
  const [custom, setCustom] = useState(() => presetRange('this-month'));
  const range = preset === 'custom' ? custom : presetRange(preset);
  const invalid = !range.from || !range.to || range.from > range.to;
  const { status, download } = useReportDownload();
  const busy = Object.values(status).some((item) => item.state === 'busy');

  function choose(next: Preset) {
    if (next === 'custom') setCustom(range);
    setPreset(next);
  }

  const group = (title: string, reports: Report[]) => (
    <div className={styles.reportGroup}>
      <h4>{title}</h4>
      <ul className={styles.reports}>
        {reports.map((report) => {
          const current = status[report.id];
          return (
            <li key={report.id}>
              <span className={styles.reportIcon} aria-hidden="true"><Icon name={report.icon} size={18} /></span>
              <div className={styles.reportText}>
                <strong>{report.title}</strong>
                <span>{report.detail}</span>
                <span className={styles.reportColumns}>Columns: {report.columns}</span>
                {current?.state === 'error' && <span className={styles.reportError} role="alert">Couldn’t download this. {current.message}</span>}
              </div>
              <Button variant={current?.state === 'done' ? 'ghost' : 'secondary'} size="sm"
                icon={current?.state === 'done' ? 'check' : current?.state === 'error' ? 'rotate-cw' : 'download'}
                disabled={invalid || busy} aria-label={`Download ${report.title} for ${invalid ? 'the chosen dates' : rangeLabel(range.from, range.to)}`}
                onClick={() => download(report.id, report, range.from, range.to)}>
                {current?.state === 'busy' ? 'Preparing…' : current?.state === 'done' ? 'Downloaded' : current?.state === 'error' ? 'Try again' : 'Download CSV'}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <Panel title="Download reports"
      description="Spreadsheets of your money and your work for the dates you choose. They open in Excel, Google Sheets or Numbers.">
      <div className={styles.rangeBar}>
        <Segmented label="Dates" value={preset} onChange={choose} options={PRESETS} />
        {preset === 'custom' ? (
          <div className={styles.rangeInputs}>
            <DatePicker aria-label="From" value={custom.from} max={custom.to || today}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCustom((c) => ({ ...c, from: e.target.value }))} />
            <span aria-hidden="true">to</span>
            <DatePicker aria-label="To" value={custom.to} min={custom.from} max={today}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCustom((c) => ({ ...c, to: e.target.value }))} />
          </div>
        ) : (
          <span className={styles.rangeLabel}>{rangeLabel(range.from, range.to)}</span>
        )}
      </div>
      {invalid && <p className={styles.reportError}>Pick a start date on or before the end date.</p>}

      {group('Money', MONEY)}
      {group('Work', OPERATIONS)}

      <p className={styles.reportFoot}>
        Amounts are in naira and times are Lagos time. Need a receipt for one payment?{' '}
        <TextLink onClick={onOpenTransactions}>Find it in Transactions</TextLink>
      </p>
    </Panel>
  );
}
