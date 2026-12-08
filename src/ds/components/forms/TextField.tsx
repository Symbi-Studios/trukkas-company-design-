import React from 'react';
import { Icon } from '../../assets/icons/Icon';
import { DatePicker } from './DatePicker';

const shell = (invalid: boolean, focused: boolean, disabled?: boolean) => ({
  display: 'flex', alignItems: 'center', gap: 8,
  height: 'var(--tk-h-input)', padding: '0 12px',
  background: disabled ? 'var(--tk-surface-sunk)' : 'var(--tk-surface)',
  border: '1px solid ' + (invalid ? 'var(--tk-danger)' : focused ? 'var(--tk-blue)' : 'var(--tk-line-strong)'),
  borderRadius: 'var(--tk-r-md)',
  boxShadow: focused ? (invalid ? 'var(--tk-focus-ring-danger)' : 'var(--tk-focus-ring)') : 'none',
  transition: 'var(--tk-transition)',
});
const input = { flex: 1, border: 0, outline: 'none', background: 'transparent',
  font: '400 14px/20px var(--tk-font-sans)', color: 'var(--tk-ink-900)', minWidth: 0 };

export function TextField({ label, required, hint, error, icon, suffix, disabled, style, ...rest }: TextFieldProps) {
  const [f, setF] = React.useState(false);
  const [revealed, setRevealed] = React.useState(false);
  if (rest.type === 'date' || rest.type === 'month') {
    const { type, ...dateProps } = rest;
    return <DatePicker {...dateProps} mode={type === 'month' ? 'month' : 'date'} label={label} required={required} hint={hint} error={error} icon={icon} suffix={suffix} disabled={disabled} style={style} />;
  }
  // Every password field gets a show/hide toggle, so people can check what they typed.
  const isPassword = rest.type === 'password';
  return (
    <label className="tk-field" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 6, minWidth: 0, ...style }}>
      {label && (
        <span style={{ font: '500 13px/18px var(--tk-font-sans)', color: 'var(--tk-ink-500)' }}>
          {label}{required && <span style={{ color: 'var(--tk-danger)' }}> *</span>}
        </span>
      )}
      <div style={shell(!!error, f, disabled)}>
        {icon && <Icon name={icon} size={16} color="var(--tk-ink-300)" />}
        <input disabled={disabled} onFocus={() => setF(true)} onBlur={() => setF(false)}
               {...rest} type={isPassword && revealed ? 'text' : rest.type} style={input} />
        {isPassword && (
          <button type="button" disabled={disabled} aria-label={revealed ? 'Hide password' : 'Show password'} aria-pressed={revealed}
            onClick={(event) => { event.preventDefault(); setRevealed((value) => !value); }}
            style={{ display: 'grid', placeItems: 'center', width: 28, height: 28, margin: '0 -6px 0 0', padding: 0, border: 0, borderRadius: 'var(--tk-r-sm)', background: 'transparent', color: 'var(--tk-ink-400)', cursor: disabled ? 'default' : 'pointer' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {revealed && <path d="M3 3l18 18" />}
            </svg>
          </button>
        )}
        {suffix}
      </div>
      {(error || hint) && (
        <span className="tk-meta" style={{ color: error ? 'var(--tk-danger)' : 'var(--tk-ink-400)' }}>
          {error || hint}
        </span>
      )}
    </label>
  );
}

/**
 * @startingPoint section="Forms" subtitle="Labelled text input with hint and error" viewport="700x150"
 */
export interface TextFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: React.ReactNode;
  required?: boolean;
  /** helper under the field */
  hint?: React.ReactNode;
  /** replaces hint and turns the border red */
  error?: React.ReactNode;
  /** leading Lucide glyph */
  icon?: string;
  /** trailing node — a unit, a counter, a small button */
  suffix?: React.ReactNode;
}
