import type { InputHTMLAttributes, SelectHTMLAttributes } from 'react';
import { forwardRef, useId } from 'react';
import { cx } from './cx';
import styles from './Field.module.css';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: Array<{ value: string; label: string }>;
  hideLabel?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, options, hideLabel, id, className, ...rest },
  ref,
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className={cx(styles.field, className)}>
      <label className={cx(styles.label, hideLabel && 'sr-only')} htmlFor={selectId}>
        {label}
      </label>
      <div className={styles.control}>
        <select ref={ref} id={selectId} {...rest}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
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
