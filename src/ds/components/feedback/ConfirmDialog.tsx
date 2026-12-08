'use client';
import React from 'react';
import { Button } from '../core/Button';
import { Modal } from './Modal';

export interface ConfirmOptions {
  title: React.ReactNode;
  /** What will happen, in one or two plain sentences. */
  body?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger for destructive moves; primary for consequential but safe ones. Default danger. */
  tone?: 'danger' | 'primary';
  /** Runs on confirm. Throw to keep the dialog open and show the message. */
  onConfirm: () => unknown | Promise<unknown>;
}

function errorText(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return typeof error === 'string' && error ? error : 'Something went wrong. Try again.';
}

/** Asks before a consequential action and says what it will do. */
export function ConfirmDialog({ open, onClose, title, body, confirmLabel = 'Confirm', cancelLabel = 'Cancel', tone = 'danger', onConfirm }: ConfirmOptions & { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const running = React.useRef(false);
  React.useEffect(() => { if (open) { setError(''); setBusy(false); running.current = false; } }, [open]);

  async function run() {
    if (running.current) return;
    running.current = true; setBusy(true); setError('');
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      running.current = false; setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={() => { if (!running.current) onClose(); }} width={420} title={title}
      footer={<>
        <Button variant="outline" disabled={busy} onClick={onClose}>{cancelLabel}</Button>
        <Button variant={tone === 'danger' ? 'danger' : 'primary'} disabled={busy} onClick={run} data-autofocus>
          {busy ? 'Working…' : confirmLabel}
        </Button>
      </>}>
      <div style={{ display: 'grid', gap: 10 }}>
        {body && <p style={{ margin: 0, font: '400 14px/21px var(--tk-font-sans)', color: 'var(--tk-ink-500)' }}>{body}</p>}
        {error && <p role="alert" style={{ margin: 0, font: '500 13px/19px var(--tk-font-sans)', color: 'var(--tk-danger)' }}>{error}</p>}
      </div>
    </Modal>
  );
}

/**
 * `const { confirm, dialog } = useConfirm();` — call `confirm({...})` from a click
 * handler and render `{dialog}` once in the screen.
 */
export function useConfirm() {
  const [options, setOptions] = React.useState<ConfirmOptions | null>(null);
  const confirm = React.useCallback((next: ConfirmOptions) => setOptions(next), []);
  const close = React.useCallback(() => setOptions(null), []);
  const dialog = <ConfirmDialog open={!!options} onClose={close} title={options?.title ?? ''} body={options?.body}
    confirmLabel={options?.confirmLabel} cancelLabel={options?.cancelLabel} tone={options?.tone}
    onConfirm={options?.onConfirm ?? (() => undefined)} />;
  return { confirm, dialog };
}
