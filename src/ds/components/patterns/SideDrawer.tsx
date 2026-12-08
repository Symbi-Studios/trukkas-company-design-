'use client';
import React from 'react';
import { IconButton } from '../core/IconButton';
import { InlineAlerts } from '../feedback/AlertSlot';
import { useDialogFocus } from '../feedback/useDialogFocus';
import { NotAvailable, isMissing } from '../core/NotAvailable';

export interface SideDrawerProps {
  /** accessible name of the dialog, e.g. "Job details" */
  label: string;
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  meta?: React.ReactNode;
  /** extra icon buttons beside the close button, e.g. "open full page" */
  headerActions?: React.ReactNode;
  /** pinned action area at the bottom */
  footer?: React.ReactNode;
  onClose: () => void;
  width?: number;
  children?: React.ReactNode;
}

/**
 * Right-hand detail drawer that slides in below the top bar, over a light scrim.
 * Closes on the scrim, the close button and Escape. Mount it only while open.
 * On phones it covers the whole screen.
 */
export function SideDrawer({ label, eyebrow, title, meta, headerActions, footer, onClose, width = 520, children }: SideDrawerProps) {
  const panelRef = React.useRef<HTMLElement | null>(null);
  useDialogFocus(panelRef, { onClose });
  return (
    <InlineAlerts>
      <button type="button" className="tk-drawer-scrim" aria-label={'Close ' + (label || 'details')} onClick={onClose} />
      <aside ref={panelRef} className="tk-drawer" role="dialog" aria-modal="true" aria-label={label} style={{ width: `min(${width}px, calc(100vw - 24px))` }}>
        <header className="tk-drawer-header">
          <div className="tk-drawer-heading">
            {eyebrow && <span className="tk-meta">{eyebrow}</span>}
            {typeof title === 'string' ? <h2 className="tk-title" style={{ fontSize: 20 }}>{title}</h2> : title}
            {meta && <span className="tk-drawer-meta">{meta}</span>}
          </div>
          <div className="tk-drawer-header-actions">
            {headerActions}
            <IconButton icon="x" label="Close" onClick={onClose} />
          </div>
        </header>
        <div className="tk-drawer-body tk-scroll">{children}</div>
        {footer && <footer className="tk-drawer-footer">{footer}</footer>}
      </aside>
    </InlineAlerts>
  );
}

/** A labelled group inside a drawer: small uppercase heading + content. */
export function DrawerSection({ title, children }: { title?: React.ReactNode; children?: React.ReactNode }) {
  return <section className="tk-drawer-section">{title && <h3>{title}</h3>}{children}</section>;
}

export interface DrawerFact { label: string; value: React.ReactNode; sub?: React.ReactNode; wide?: boolean }

/** Two-column key/value grid for drawers. A missing value shows the Not available badge. */
export function DrawerFacts({ items }: { items: DrawerFact[] }) {
  return (
    <dl className="tk-drawer-facts">
      {items.map((item) => (
        <div key={item.label} className={item.wide ? 'wide' : undefined}>
          <dt>{item.label}</dt>
          <dd>{isMissing(item.value) ? <NotAvailable /> : item.value}{item.sub && <small>{item.sub}</small>}</dd>
        </div>
      ))}
    </dl>
  );
}
