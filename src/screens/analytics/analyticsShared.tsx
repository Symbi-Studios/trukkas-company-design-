'use client';

import React from 'react';
import { formatNairaAmount, formatNairaShort } from '../../domain/money';
import type { Period } from '../../store/features/analytics/analyticsContracts';
import styles from './Analytics.module.css';

const DAY = 86400000;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export const fmtCount = (value: number | null | undefined) => finite(value) ? value.toLocaleString('en-NG') : null;
export const fmtMoney = (value: number) => formatNairaShort(value);
export const fmtMoneyFull = (value: number) => formatNairaAmount(value);
export const fmtPercent = (value: number | null | undefined, digits = 1) => finite(value) ? `${value.toLocaleString('en-NG', { maximumFractionDigits: digits })}%` : null;

/** Today in Lagos as YYYY-MM-DD. */
export function lagosToday() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (name: string) => parts.find((item) => item.type === name)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

const shift = (iso: string, days: number) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * DAY).toISOString().slice(0, 10);

/** The calendar dates a period covers, matching the API's rolling windows (ytd starts 1 January). */
export function rangeFor(period: Period) {
  const to = lagosToday();
  const days = { '7d': 7, '30d': 30, '90d': 90, '12m': 365 }[period as '7d'];
  const from = period === 'ytd' ? `${to.slice(0, 4)}-01-01` : shift(to, -(days - 1));
  return { from, to };
}

export function previousRange({ from, to }: { from: string; to: string }) {
  const length = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;
  return { from: shift(from, -length), to: shift(from, -1) };
}

/** "Nov 11 – 17", "Oct 28 – Nov 3", with years only when they aren't this year. */
export function shortRange({ from, to }: { from: string; to: string }) {
  const a = new Date(`${from}T00:00:00Z`), b = new Date(`${to}T00:00:00Z`);
  const thisYear = new Date().getUTCFullYear();
  const sameYear = a.getUTCFullYear() === b.getUTCFullYear();
  const fmt = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(date);
  const year: Intl.DateTimeFormatOptions = sameYear && a.getUTCFullYear() === thisYear ? {} : { year: 'numeric' };
  if (from === to) return fmt(a, { month: 'short', day: 'numeric', ...year });
  const start = fmt(a, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
  const end = a.getUTCMonth() === b.getUTCMonth() && sameYear ? fmt(b, { day: 'numeric', ...year }) : fmt(b, { month: 'short', day: 'numeric', ...year });
  return `${start} – ${end}`;
}

/** A percent change ready for MetricStrip: "+12.3%", with its direction. */
export function percentChange(percent: number | null | undefined): { change?: string; direction?: 'up' | 'down' | null } {
  if (!finite(percent)) return {};
  return {
    change: `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${fmtPercent(Math.abs(percent))}`,
    direction: percent > 0 ? 'up' : percent < 0 ? 'down' : null,
  };
}

/** A quiet bordered section: title, optional description and right-hand action. */
export function Panel({ title, description, action, children, flush = false }: {
  title?: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; children?: React.ReactNode; flush?: boolean;
}) {
  return (
    <section className={styles.panel}>
      {(title || action) && (
        <header className={styles.panelHead}>
          <div className={styles.panelTitle}>
            <h3>{title}</h3>
            {description && <p>{description}</p>}
          </div>
          {action && <div className={styles.panelAction}>{action}</div>}
        </header>
      )}
      <div className={flush ? styles.panelBodyFlush : styles.panelBody}>{children}</div>
    </section>
  );
}

/** One quiet line where a section has nothing to show. */
export function Quiet({ children }: { children: React.ReactNode }) {
  return <p className={styles.quiet}>{children}</p>;
}

export function TextLink({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return <button type="button" className={styles.textLink} onClick={onClick}>{children}</button>;
}

/** Segmented control (same look as the period switch). */
export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void; label: string;
}) {
  return (
    <div className="tk-period-toggle" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" role="radio" aria-checked={value === option.value}
          className={value === option.value ? 'active' : undefined} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Placeholder block while a section loads. */
export function SectionLoading() {
  return <div className={styles.placeholder} aria-busy="true" />;
}
