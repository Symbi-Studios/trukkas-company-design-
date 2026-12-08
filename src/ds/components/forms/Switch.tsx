import React from 'react';

/** On/off toggle. A real button with role="switch", so it works with the keyboard and screen readers.
 *  `checked={null}` means the value isn't known yet and shows "—". */
export function Switch({ checked, label, hint, disabled, onChange, style }: SwitchProps) {
  const unknown = checked === null;
  return (
    <label style={{ display: 'inline-flex', alignItems: hint ? 'flex-start' : 'center', gap: 12,
                    cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, ...style }}>
      <button type="button" role="switch" aria-checked={unknown ? 'mixed' : !!checked} disabled={disabled || unknown}
        onClick={() => onChange?.(!checked)}
        style={{ width: 38, height: 22, borderRadius: 999, flex: '0 0 auto', padding: 2, border: 0, margin: 0,
                 background: checked ? 'var(--tk-blue-solid)' : 'var(--tk-line-strong)', cursor: 'inherit',
                 transition: 'var(--tk-transition)', display: 'flex', alignItems: 'center',
                 justifyContent: unknown ? 'center' : checked ? 'flex-end' : 'flex-start' }}>
        {unknown ? <span className="tk-meta" aria-hidden="true">—</span> : <span aria-hidden="true" style={{ width: 18, height: 18, borderRadius: 999, background: '#fff',
                       boxShadow: '0 1px 2px rgba(0,8,36,.2)', transition: 'var(--tk-transition)' }} />}
      </button>
      {label && (
        <span style={{ display: 'grid', gap: 2 }}>
          <span style={{ font: '500 14px/20px var(--tk-font-sans)', color: 'var(--tk-ink-700)' }}>{label}</span>
          {hint && <span className="tk-meta">{hint}</span>}
        </span>
      )}
    </label>
  );
}

export interface SwitchProps {
  /** null = not known yet */
  checked?: boolean | null;
  label?: React.ReactNode;
  /** explanatory line under the label, e.g. "Can create, edit and deactivate user accounts." */
  hint?: React.ReactNode;
  disabled?: boolean;
  onChange?: (next: boolean) => void;
  style?: React.CSSProperties;
}
