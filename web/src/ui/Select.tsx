import type { InputHTMLAttributes, SelectHTMLAttributes, ReactNode } from 'react';
import { forwardRef, useId } from 'react';
import { cx } from './cx';
import styles from './Field.module.css';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: Array<{ value: string; label: string }>;
  hideLabel?: boolean;
  hint?: string;
  error?: string;
  icon?: ReactNode;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, options, hideLabel, hint, error, icon, id, className, 'aria-describedby': externalDescription, 'aria-invalid': externalInvalid, ...rest },
  ref,
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className={cx(styles.field, error && styles.invalid, className)}>
      <label className={cx(styles.label, hideLabel && 'sr-only')} htmlFor={selectId}>
        {label}
      </label>
      <div className={styles.control}>
        <select ref={ref} id={selectId} aria-invalid={error ? true : externalInvalid} aria-describedby={[externalDescription, error ? `${selectId}-error` : hint ? `${selectId}-hint` : undefined].filter(Boolean).join(' ') || undefined} {...rest}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {icon}
      </div>
      {error ? <p id={`${selectId}-error`} className={styles.error} role="alert">{error}</p> : hint ? <p id={`${selectId}-hint`} className={styles.hint}>{hint}</p> : null}
    </div>
  );
});

export function Checkbox({ label, ...rest }: InputLikeProps) {
  return (
    <label className={styles.check}>
      <input type="checkbox" {...rest} />
      {label}
    </label>
  );
}

export function Switch({ label, ...rest }: InputLikeProps) {
  return (
    <label className={styles.check}>
      <input type="checkbox" role="switch" {...rest} />
      {label}
    </label>
  );
}

type InputLikeProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: string };
