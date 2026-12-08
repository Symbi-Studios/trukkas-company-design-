import { useCallback, useEffect, useRef, useState } from 'react';
import { Card, Icon } from '../ds';

export type ToastTone = 'success' | 'error' | 'info';
export interface ToastState { id: number; text: string; tone: ToastTone; dismiss: () => void }

const TONE_ICON: Record<ToastTone, [string, string]> = {
  success: ['circle-check', 'var(--tk-success)'],
  error: ['circle-alert', 'var(--tk-danger)'],
  info: ['info', 'var(--tk-blue)'],
};

/**
 * Transient message in the top-right corner. `const [toast, show] = useToast();`
 * then `show('Saved.')`, `show(message, 'error')` or `show(text, 'info')`.
 * Errors stay up longer; every toast can be closed.
 */
export function useToast(duration = 5000) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const nextId = useRef(1);
  const dismiss = useCallback(() => setToast(null), []);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(dismiss, toast.tone === 'error' ? Math.max(duration, 8000) : duration);
    return () => clearTimeout(timer);
  }, [toast, duration, dismiss]);
  const show = useCallback((text: string, tone: ToastTone = 'success') => {
    if (!text) return;
    setToast({ id: nextId.current++, text, tone, dismiss });
  }, [dismiss]);
  return [toast, show] as const;
}

export function Toast({ message }: { message: ToastState | null }) {
  if (!message) return null;
  const [icon, color] = TONE_ICON[message.tone] ?? TONE_ICON.success;
  return (
    <div role={message.tone === 'error' ? 'alert' : 'status'} style={{ position: 'fixed', top: 20, right: 20, zIndex: 200, maxWidth: 'min(440px, calc(100vw - 40px))' }}>
      <Card key={message.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '12px 8px 12px 14px', boxShadow: 'var(--tk-shadow-menu)' }}>
        <Icon name={icon} size={16} color={color} style={{ marginTop: 2, flex: '0 0 auto' }} />
        <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{message.text}</span>
        <button type="button" aria-label="Dismiss" onClick={message.dismiss}
          style={{ width: 24, height: 24, display: 'grid', placeItems: 'center', border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--tk-ink-400)', borderRadius: 'var(--tk-r-sm)', flex: '0 0 auto' }}>
          <Icon name="x" size={14} />
        </button>
      </Card>
    </div>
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
