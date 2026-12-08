import React from 'react';
import { Icon } from '../../assets/icons/Icon';
import { useDialogFocus } from './useDialogFocus';
import { InlineAlerts } from './AlertSlot';

/** Centered dialog over a scrim. Controlled — mount only what's `open`.
 *  Closes on scrim click, the × button, and Escape (top dialog only when stacked).
 *  Focus stays inside while open and returns to the opener on close.
 *  `closable={false}` keeps it open until an action in the dialog closes it. */
export function Modal({ open, onClose, title, description, width = 480, footer, children, style, closable = true }: ModalProps) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const close = closable ? onClose : undefined;
  useDialogFocus(panelRef, { active: open, onClose: close });

  if (!open) return null;
  return (
    <div className="tk-modal-scrim" role="presentation" onClick={close}
      style={{ position: 'fixed', inset: 0, background: 'var(--tk-scrim)', zIndex: 'var(--tk-z-modal)' as unknown as number,
               display: 'grid', placeItems: 'center', padding: 24,
               animation: 'tk-fade-in var(--tk-dur) var(--tk-ease)' }}>
      <div ref={panelRef} className="tk-modal" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}
        onClick={(e) => e.stopPropagation()}
        style={{ width, maxWidth: '100%', maxHeight: '86vh', display: 'flex', flexDirection: 'column',
                 background: 'var(--tk-surface)', borderRadius: 'var(--tk-r-2xl)',
                 boxShadow: 'var(--tk-shadow-modal)', animation: 'tk-menu-in var(--tk-dur) var(--tk-ease)',
                 ...style }}>
        <div className="tk-modal-header" style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '20px 24px 16px' }}>
          <div style={{ flex: 1, display: 'grid', gap: 4, minWidth: 0 }}>
            {title && <h2 className="tk-title" style={{ fontSize: 18 }}>{title}</h2>}
            {description && <span className="tk-meta">{description}</span>}
          </div>
          {closable && <button type="button" onClick={onClose} aria-label="Close"
            style={{ width: 30, height: 30, display: 'grid', placeItems: 'center', border: 0,
                     background: 'transparent', cursor: 'pointer', color: 'var(--tk-ink-400)',
                     borderRadius: 'var(--tk-r-sm)', flex: '0 0 auto' }}>
            <Icon name="x" size={18} />
          </button>}
        </div>
        <div className="tk-scroll tk-modal-body" style={{ padding: '0 24px 20px', overflow: 'auto', flex: 1, minHeight: 0 }}>
          <InlineAlerts>{children}</InlineAlerts>
        </div>
        {footer && (
          <div className="tk-modal-footer" style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', padding: '16px 24px',
                       borderTop: '1px solid var(--tk-line)', flex: '0 0 auto' }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * @startingPoint section="Feedback" subtitle="Centered dialog over a scrim" viewport="600x420"
 */
export interface ModalProps {
  open: boolean;
  onClose?: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** Panel width in px. Default 480. */
  width?: number;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  style?: React.CSSProperties;
  /** false hides × and ignores Escape and scrim clicks (e.g. until backup codes are saved). Default true. */
  closable?: boolean;
}
