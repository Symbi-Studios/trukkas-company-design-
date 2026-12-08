'use client';
// One app-wide toast stack: a compact inverted chip, bottom right, newest nearest the edge
// (same as the admin app). <ToastHost /> lives in the app shell; screens call
// `const showToast = useToast();` then `showToast('Saved.')`, `showToast(message, 'error')`
// or `showToast(text, 'info')`. Errors stay up longer and are announced as alerts.
import React from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ds';
import './Toast.css';

export type ToastTone = 'success' | 'error' | 'info';
interface ToastEntry { id: number; text: string; tone: ToastTone; duration: number }

const listeners = new Set<(toast: ToastEntry) => void>();
let nextId = 1;
const MAX_VISIBLE = 3;
const ICON: Record<ToastTone, string> = { success: 'circle-check', error: 'circle-alert', info: 'info' };

export function showToast(text: string, tone: ToastTone = 'success', duration = 4200) {
  const message = typeof text === 'string' ? text.trim() : text;
  if (!message) return;
  const entry = { id: nextId++, text: message, tone, duration: tone === 'error' ? Math.max(duration, 8000) : duration };
  listeners.forEach((listener) => listener(entry));
}

/** Returns the shared `showToast` (kept as a hook so screens read the same as before). */
export function useToast() {
  return showToast;
}

function ToastItem({ toast, onRemove }: { toast: ToastEntry; onRemove: (id: number) => void }) {
  const [leaving, setLeaving] = React.useState(false);
  const leave = React.useCallback(() => setLeaving(true), []);
  return (
    <div className={'tk-toast' + (leaving ? ' leaving' : '')} data-tone={toast.tone} role={toast.tone === 'error' ? 'alert' : 'status'}
      onAnimationEnd={(event) => { if (leaving && event.target === event.currentTarget) onRemove(toast.id); }}>
      <span className="tk-toast-icon" aria-hidden="true"><Icon name={ICON[toast.tone]} size={16} color="currentColor" /></span>
      <span className="tk-toast-message">{toast.text}</span>
      <button type="button" className="tk-toast-close" aria-label="Dismiss" onClick={leave}><Icon name="x" size={14} color="currentColor" /></button>
      <span className="tk-toast-timer" style={{ animationDuration: toast.duration + 'ms' }} onAnimationEnd={leave} aria-hidden="true" />
    </div>
  );
}

export function ToastHost() {
  const [items, setItems] = React.useState<ToastEntry[]>([]);
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    setMounted(true);
    const listener = (toast: ToastEntry) => setItems((current) => [toast, ...current.filter((item) => item.text !== toast.text)].slice(0, MAX_VISIBLE));
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  const remove = React.useCallback((id: number) => setItems((current) => current.filter((item) => item.id !== id)), []);
  if (!mounted) return null;
  return createPortal(
    <div className="tk-toast-stack" aria-live="polite" aria-atomic="false">
      {items.map((toast) => <ToastItem key={toast.id} toast={toast} onRemove={remove} />)}
    </div>,
    document.body,
  );
}

/** Copies the current page (or `path`) URL and reports it through `show`. */
export async function copyLink(show: (message: string, tone?: ToastTone) => void, path?: string) {
  const url = path ? window.location.origin + path : window.location.href;
  try {
    await navigator.clipboard.writeText(url);
    show('Link copied to clipboard.');
  } catch {
    show(`Couldn't copy. Link: ${url}`, 'info');
  }
}
