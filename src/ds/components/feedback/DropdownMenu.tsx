'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../assets/icons/Icon';

const useBrowserLayoutEffect = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect;

/**
 * The "More Actions" sheet. items = [{ label, icon, tone, onClick } | { section: 'MANAGE RULE' } | { divider: true }]
 */
export function DropdownMenu({ items = [], width = 240, open = true, onClose, label, style }: DropdownMenuProps) {
  if (!open) return null;
  return <MenuContent items={items} width={width} onClose={onClose} label={label} style={style} />;
}

function menuItems(menu: HTMLElement | null) {
  return Array.from(menu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);
}

function MenuContent({ items, width, onClose, label, style }: { items: MenuItem[]; width: number; onClose?: () => void; label?: string; style?: React.CSSProperties }) {
  const anchorRef = React.useRef<HTMLSpanElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const [portal, setPortal] = React.useState<HTMLElement | null>(null);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  const interactive = Boolean(onClose);

  // A live menu (one with onClose) takes focus, closes on Escape, Tab or a click outside,
  // and hands focus back to whatever opened it.
  React.useEffect(() => {
    if (!interactive) return undefined;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const trigger = anchorRef.current?.parentElement?.parentElement ?? null;
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || trigger?.contains(target)) return;
      closeRef.current?.();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') closeRef.current?.();
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
      const active = document.activeElement;
      // Only take focus back if it was still in the menu (choosing a row may have moved it, e.g. into a dialog).
      if (opener?.isConnected && (!active || active === document.body || !active.isConnected || active.closest('.tk-dropdown-menu'))) opener.focus({ preventScroll: true });
    };
  }, [interactive]);

  // Focus the first row once the menu has settled where it will stay (it may move into a
  // portal after the first render, which would drop focus taken any earlier).
  React.useEffect(() => {
    if (interactive) menuItems(menuRef.current)[0]?.focus({ preventScroll: true });
  }, [interactive, portal]);

  function onMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' || event.key === ' ') { event.stopPropagation(); return; }
    if (!interactive) return;
    const rows = menuItems(menuRef.current);
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    const move = (index: number) => { event.preventDefault(); rows[(index + rows.length) % rows.length]?.focus(); };
    if (event.key === 'ArrowDown') move(at + 1);
    else if (event.key === 'ArrowUp') move(at < 0 ? rows.length - 1 : at - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(rows.length - 1);
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeRef.current?.(); }
    else if (event.key === 'Tab') closeRef.current?.();
  }

  useBrowserLayoutEffect(() => {
    // Keep inline design-system examples in flow. Floating menus must escape
    // scroll containers and card clipping rather than changing table overflow.
    const parent = anchorRef.current?.parentElement;
    if (parent && ['absolute', 'fixed'].includes(getComputedStyle(parent).position)) setPortal(document.body);
  }, []);

  useBrowserLayoutEffect(() => {
    if (!portal) return undefined;
    const anchor = anchorRef.current!;
    const menu = menuRef.current!;
    const trigger = anchor.parentElement!.parentElement!;
    const control = trigger.firstElementChild ?? trigger;
    function positionMenu() {
      const point = anchor.getBoundingClientRect();
      const triggerRect = control.getBoundingClientRect();
      const viewport = window.visualViewport;
      const leftEdge = (viewport?.offsetLeft ?? 0) + 12;
      const topEdge = (viewport?.offsetTop ?? 0) + 12;
      const rightEdge = leftEdge + (viewport?.width ?? window.innerWidth) - 24;
      const bottomEdge = topEdge + (viewport?.height ?? window.innerHeight) - 24;
      menu.style.maxWidth = `${Math.max(0, Math.min(280, rightEdge - leftEdge))}px`;
      const gap = Math.max(0, point.top - trigger.getBoundingClientRect().bottom);
      const belowTop = Math.max(point.top, triggerRect.bottom + gap);
      const below = Math.max(0, bottomEdge - belowTop);
      const above = Math.max(0, triggerRect.top - gap - topEdge);
      const desiredHeight = Math.min(520, menu.scrollHeight + 2);
      const flip = desiredHeight > below && above > below;
      menu.style.maxHeight = `${Math.min(520, flip ? above : below)}px`;
      const top = flip ? triggerRect.top - gap - menu.offsetHeight : belowTop;
      menu.style.left = `${Math.max(leftEdge, Math.min(point.left, rightEdge - menu.offsetWidth))}px`;
      menu.style.top = `${Math.max(topEdge, Math.min(top, bottomEdge - menu.offsetHeight))}px`;
      menu.style.visibility = triggerRect.bottom > topEdge && triggerRect.top < bottomEdge && triggerRect.right > leftEdge && triggerRect.left < rightEdge ? 'visible' : 'hidden';
    }
    positionMenu();
    const observer = new ResizeObserver(positionMenu);
    observer.observe(menu);
    observer.observe(trigger);
    observer.observe(control);
    window.addEventListener('scroll', positionMenu, true);
    window.addEventListener('resize', positionMenu);
    window.visualViewport?.addEventListener('resize', positionMenu);
    window.visualViewport?.addEventListener('scroll', positionMenu);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', positionMenu, true);
      window.removeEventListener('resize', positionMenu);
      window.visualViewport?.removeEventListener('resize', positionMenu);
      window.visualViewport?.removeEventListener('scroll', positionMenu);
    };
  }, [portal, width, style]);

  const menu = (
    <div ref={menuRef} className="tk-dropdown-menu" role="menu" aria-label={label}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={onMenuKeyDown}
      style={{
      width, padding: 6, background: 'var(--tk-surface)', borderRadius: 'var(--tk-r-lg)',
      border: '1px solid var(--tk-line)', boxShadow: 'var(--tk-shadow-menu)',
      animation: 'tk-menu-in var(--tk-dur) var(--tk-ease)', ...style,
      ...(portal ? { position: 'fixed', zIndex: 'var(--tk-z-popover)' as unknown as number, visibility: 'hidden' } : {}),
    }}>
      {items.map((it, i) => {
        if (it.divider) return <div key={i} style={{ height: 1, background: 'var(--tk-line)', margin: '6px 0' }} />;
        if (it.section) return (
          <div key={i} style={{ padding: '10px 10px 6px', font: '600 10px/14px var(--tk-font-sans)',
                                letterSpacing: '0.6px', textTransform: 'uppercase',
                                color: 'var(--tk-ink-300)' }}>{it.section}</div>
        );
        const danger = it.tone === 'danger';
        return <MenuRow key={i} item={it} danger={danger} onClose={onClose} />;
      })}
    </div>
  );
  return <>
    <span ref={anchorRef} aria-hidden="true" style={{ display: portal ? 'block' : 'none', width: style?.width ?? width, maxWidth: 'min(280px, calc(100vw - 24px))', height: 0 }} />
    {portal ? createPortal(menu, portal) : menu}
  </>;
}

function MenuRow({ item, danger, onClose }: { item: MenuItem; danger: boolean; onClose?: () => void }) {
  const [hot, setHot] = React.useState(false);
  return (
    <button type="button" role="menuitem" tabIndex={-1} disabled={item.disabled} aria-disabled={item.disabled || undefined}
      onClick={item.disabled ? undefined : () => { item.onClick?.(); onClose?.(); }}
      onMouseEnter={() => setHot(!item.disabled)} onMouseLeave={() => setHot(false)}
      onFocus={() => setHot(!item.disabled)} onBlur={() => setHot(false)}
      style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '9px 10px',
               border: 0, borderRadius: 'var(--tk-r-sm)', cursor: item.disabled ? 'default' : 'pointer', textAlign: 'left',
               background: hot ? (danger ? 'var(--tk-danger-soft)' : 'var(--tk-surface-sunk)') : 'transparent',
               color: item.disabled ? 'var(--tk-ink-400)' : danger ? 'var(--tk-danger)' : 'var(--tk-ink-700)',
               font: '500 13px/18px var(--tk-font-sans)', transition: 'var(--tk-transition)' }}>
      {item.icon && <Icon name={item.icon} size={16} />}
      <span style={{ flex: 1 }}>{item.label}</span>
      {item.trailing}
    </button>
  );
}

export interface MenuItem {
  label?: React.ReactNode;
  icon?: string;
  tone?: 'default' | 'danger';
  onClick?: () => void;
  trailing?: React.ReactNode;
  /** shown but not clickable */
  disabled?: boolean;
  /** uppercase group heading instead of a row */
  section?: string;
  divider?: boolean;
}
export interface DropdownMenuProps {
  items: MenuItem[];
  width?: number;
  open?: boolean;
  /** Makes it a live menu: focus moves in, arrow keys move between rows, Escape / Tab / outside click / choosing a row call this. */
  onClose?: () => void;
  /** Accessible name, e.g. "Actions for ABC-123". */
  label?: string;
  style?: React.CSSProperties;
}
