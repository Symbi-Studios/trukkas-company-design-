'use client';
import React from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../assets/icons/Icon';
import { AlertSlotContext, InlineAlertContext } from './AlertSlot';

const TONES = {
  info:    ['var(--tk-info-soft)', 'var(--tk-blue)', 'info'],
  success: ['var(--tk-success-soft)', 'var(--tk-success)', 'circle-check'],
  warning: ['var(--tk-warning-soft)', 'var(--tk-warning-ink)', 'triangle-alert'],
  danger:  ['var(--tk-danger-soft)', 'var(--tk-danger)', 'circle-alert'],
};
const textKey = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/**
 * Explanatory strip. Says what happened, why, and what may be done next.
 * With `page`, a `danger` or `warning` banner renders as a full-width, dismissible bar
 * under the top bar (see AlertSlot), for problems with the whole page such as a failed load.
 * Inside modals, and without `page`, it stays inline where it is placed.
 */
export function Banner({ tone = 'info', page = false, icon, title, children, action, onClose, style }: BannerProps) {
  const slot = React.useContext(AlertSlotContext);
  const inline = React.useContext(InlineAlertContext);
  const [dismissed, setDismissed] = React.useState(false);
  const signature = textKey(title) + '|' + textKey(children);
  React.useEffect(() => { setDismissed(false); }, [signature]);
  const [bg, fg, def] = TONES[tone] || TONES.info;
  const role = tone === 'danger' ? 'alert' : tone === 'warning' ? 'status' : undefined;

  if (page && (tone === 'danger' || tone === 'warning') && slot && !inline) {
    if (dismissed) return null;
    const dismiss = () => { setDismissed(true); onClose?.(); };
    return createPortal(
      <div className={'tk-alert-bar ' + tone} role={role}>
        <Icon name={icon || def} size={18} color="currentColor" style={{ flex: '0 0 auto' }} />
        <div className="tk-alert-bar-text">
          {title && <strong>{title}</strong>}
          {children && <span>{children}</span>}
        </div>
        {action && <div className="tk-alert-bar-action">{action}</div>}
        <button type="button" className="tk-alert-bar-close" aria-label="Dismiss" onClick={dismiss}>
          <Icon name="x" size={16} color="currentColor" />
        </button>
      </div>,
      slot,
    );
  }

  return (
    <div role={role} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px',
                  borderRadius: 'var(--tk-r-lg)', background: bg, ...style }}>
      <Icon name={icon || def} size={18} color={fg} style={{ marginTop: 1 }} />
      <div style={{ flex: 1, display: 'grid', gap: 3 }}>
        {title && <span style={{ font: '600 14px/20px var(--tk-font-sans)', color: fg }}>{title}</span>}
        {children && (
          <span style={{ font: '400 13px/19px var(--tk-font-sans)', color: 'var(--tk-ink-500)' }}>{children}</span>
        )}
      </div>
      {action}
    </div>
  );
}

export interface BannerProps {
  tone?: 'info' | 'success' | 'warning' | 'danger';
  /** danger/warning only: show as the page alert bar under the top bar */
  page?: boolean;
  /** override the default glyph for the tone */
  icon?: string;
  title?: React.ReactNode;
  children?: React.ReactNode;
  /** trailing control, usually a small Button */
  action?: React.ReactNode;
  /** called when a page bar is dismissed */
  onClose?: () => void;
  style?: React.CSSProperties;
}
