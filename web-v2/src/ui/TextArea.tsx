import type { TextareaHTMLAttributes } from 'react';
import { forwardRef, useId } from 'react';
import { cx } from './cx';
import styles from './Field.module.css';

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hideLabel?: boolean;
  hint?: string;
  error?: string;
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { label, hideLabel, hint, error, id, className, rows = 4, 'aria-describedby': externalDescription, 'aria-invalid': externalInvalid, ...rest },
  ref,
) {
  const autoId = useId();
  const areaId = id ?? autoId;
  return (
    <div className={cx(styles.field, error && styles.invalid, className)}>
      <label className={cx(styles.label, hideLabel && 'sr-only')} htmlFor={areaId}>
        {label}
      </label>
      <textarea
        ref={ref}
        id={areaId}
        rows={rows}
        className={styles.textarea}
        aria-invalid={error ? true : externalInvalid}
        aria-describedby={[externalDescription, error ? `${areaId}-error` : hint ? `${areaId}-hint` : undefined].filter(Boolean).join(' ') || undefined}
        {...rest}
      />
      {error ? (
        <p id={`${areaId}-error`} className={styles.error} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${areaId}-hint`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
});
