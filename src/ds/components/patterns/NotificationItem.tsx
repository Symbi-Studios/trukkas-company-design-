import React from 'react';
import { Icon } from '../../assets/icons/Icon';

const TINT = { blue: ['var(--tk-blue-soft)', 'var(--tk-blue)'],
               orange: ['var(--tk-orange-soft)', 'var(--tk-orange)'],
               green: ['var(--tk-success-soft)', 'var(--tk-success)'],
               purple: ['var(--tk-purple-soft)', 'var(--tk-purple)'],
               red: ['var(--tk-danger-soft)', 'var(--tk-danger)'] };

/**
 * Notification / announcement row: typed glyph, title, preview, meta, unread marker.
 * With `onClick` the row is a real button. Pass `expanded` to show the full text
 * and `children` (e.g. an "Open job" action) under it.
 */
export function NotificationItem({ icon = 'bell', tone = 'blue', title, preview, meta,
                                   badge, unread, onClick, expanded, children, style }: NotificationItemProps) {
  const [bg, fg] = TINT[tone] || TINT.blue;
  const expandable = expanded !== undefined;
  const row = (
    <>
      <span style={{ width: 32, height: 32, borderRadius: 'var(--tk-r-sm)', background: bg, color: fg,
                     display: 'grid', placeItems: 'center', flex: '0 0 auto' }}>
        <Icon name={icon} size={16} />
      </span>
      <span style={{ flex: 1, minWidth: 0, display: 'grid', gap: 3 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ font: '600 13px/18px var(--tk-font-sans)', color: 'var(--tk-ink-900)' }}>{title}</span>
          {unread && <span aria-label="Unread" style={{ width: 7, height: 7, borderRadius: 999, background: 'var(--tk-blue)', flex: '0 0 auto' }} />}
        </span>
        {preview && (
          <span style={{ font: '400 12px/17px var(--tk-font-sans)', color: expanded ? 'var(--tk-ink-700)' : 'var(--tk-ink-400)',
                         overflowWrap: 'anywhere',
                         ...(expanded ? { whiteSpace: 'pre-wrap' } : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }) }}>{preview}</span>
        )}
        {meta && <span className="tk-meta">{meta}</span>}
      </span>
      {badge}
      {expandable && <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color="var(--tk-ink-400)" style={{ marginTop: 8 }} />}
    </>
  );
  const rowStyle: React.CSSProperties = { display: 'flex', gap: 12, padding: '14px 0', width: '100%', textAlign: 'left' };
  return (
    <div style={{ borderBottom: '1px solid var(--tk-line)', ...style }}>
      {onClick ? (
        <button type="button" onClick={onClick} aria-expanded={expandable ? expanded : undefined} className="tk-notification-row"
          style={{ ...rowStyle, border: 0, background: 'transparent', cursor: 'pointer', font: 'inherit', color: 'inherit', borderRadius: 'var(--tk-r-sm)' }}>
          {row}
        </button>
      ) : <div style={rowStyle}>{row}</div>}
      {expanded && children && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '0 0 14px 44px' }}>{children}</div>}
    </div>
  );
}

export interface NotificationItemProps {
  icon?: string;
  tone?: 'blue' | 'orange' | 'green' | 'purple' | 'red';
  title: React.ReactNode;
  preview?: React.ReactNode;
  meta?: React.ReactNode;
  badge?: React.ReactNode;
  unread?: boolean;
  onClick?: () => void;
  /** Set (true/false) to make the row expandable: full text when true, two lines when false. */
  expanded?: boolean;
  /** Shown under the row while expanded, outside the button (actions go here). */
  children?: React.ReactNode;
  style?: React.CSSProperties;
}
