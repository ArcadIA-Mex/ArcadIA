import type { InputHTMLAttributes, ReactNode } from 'react';
import { forwardRef, useId, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cx } from './cx';
import styles from './Field.module.css';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label: string;
  icon?: ReactNode;
  hint?: string;
  error?: string;
  /** Labels for the show/hide toggle on password fields. */
  revealLabels?: { show: string; hide: string };
  revealIcon?: ReactNode;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, icon, hint, error, type = 'text', id, className, revealLabels, revealIcon, disabled, 'aria-describedby': externalDescription, 'aria-invalid': externalInvalid, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const inputRef = useRef<HTMLInputElement>(null);
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === 'password';
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;

  return (
    <div
      className={cx(styles.field, error && styles.invalid, className)}
      onClick={(event) => {
        if (type === 'date' && event.target !== inputRef.current && !(event.target instanceof HTMLLabelElement)) {
          try { inputRef.current?.showPicker?.(); } catch { /* The native input remains usable when showPicker is unavailable. */ }
        }
      }}
    >
      <label className={styles.label} htmlFor={inputId}>
        {label}
      </label>
      <div className={styles.control}>
        {icon}
        <input
          ref={(node) => {
            inputRef.current = node;
            if (typeof ref === 'function') ref(node);
            else if (ref) ref.current = node;
          }}
          id={inputId}
          type={isPassword && revealed ? 'text' : type}
          aria-invalid={error ? true : externalInvalid}
          aria-describedby={[externalDescription, describedBy].filter(Boolean).join(' ') || undefined}
          disabled={disabled}
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            className={styles.iconButton}
            disabled={disabled}
            onClick={() => setRevealed((r) => !r)}
            aria-label={revealed ? (revealLabels?.hide ?? 'Ocultar contraseña') : (revealLabels?.show ?? 'Mostrar contraseña')}
            aria-pressed={revealed}
          >
            {revealed ? <EyeOff size={16} /> : revealIcon ?? <Eye size={16} />}
          </button>
        )}
      </div>
      {error ? (
        <p id={`${inputId}-error`} className={styles.error} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
});
