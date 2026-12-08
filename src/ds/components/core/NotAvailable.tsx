import React from 'react';

/** Neutral badge for a value the API didn't return (never a bare "—"). */
export function NotAvailable({ label = 'Not available', style }: { label?: string; style?: React.CSSProperties }) {
  return <span className="tk-na" style={style}>{label}</span>;
}

/** True for values that should show as "Not available": null, undefined, '', '—', '-'. NaN too. */
export function isMissing(value: unknown): value is null | undefined | '' {
  return value == null || (typeof value === 'number' && Number.isNaN(value))
    || (typeof value === 'string' && ['', '—', '-', '–'].includes(value.trim()));
}

/** Render `value`, or the Not available badge when it's missing. */
export function orNA<T>(value: T, label?: string): T | React.ReactElement {
  return isMissing(value) ? <NotAvailable label={label} /> : value;
}

/**
 * Placeholder for a value that is still on its way — a soft shimmer bar, never a dash.
 * Use it while a request is loading; switch to <NotAvailable /> only once the
 * request has finished without the value.
 */
export function ValueLoading({ width = 64, height = 14, label = 'Loading', style }: { width?: number | string; height?: number; label?: string; style?: React.CSSProperties }) {
  return (
    <span className="tk-value-loading" role="status" style={{ width, height, ...style }}>
      <span className="tk-sr-only">{label}</span>
    </span>
  );
}
