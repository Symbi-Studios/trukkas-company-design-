import React from 'react';

export interface RouteStackProps { from?: React.ReactNode; to?: React.ReactNode; wrap?: boolean; style?: React.CSSProperties }

/** Origin → destination stacked vertically with a start dot, end dot and a dashed connector. */
export function RouteStack({ from, to, wrap = false, style }: RouteStackProps) {
  const text = (value: React.ReactNode) => (typeof value === 'string' ? value : undefined);
  return (
    <span className={'tk-route' + (wrap ? ' wrap' : '')} style={style}>
      <span className="tk-route-dot" /><span className="tk-route-text" title={text(from)}>{from || 'Not available'}</span>
      <span className="tk-route-dot end" /><span className="tk-route-text" title={text(to)}>{to || 'Not available'}</span>
    </span>
  );
}
