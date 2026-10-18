import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { forwardRef } from 'react';
import { cx } from './cx';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'dark' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  block?: boolean;
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', block, loading, icon, disabled, children, className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(styles.button, styles[variant], size === 'sm' && styles.sm, block && styles.block, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      <span className={styles.icon} aria-hidden>{loading ? <span className={styles.spinner} /> : icon}</span>
      <span>{children}</span>
    </button>
  );
});

/** Button styles for links (react-router `<Link>` or `<a>`). */
export function buttonClass(variant: ButtonVariant = 'primary', opts: { size?: 'md' | 'sm'; block?: boolean } = {}) {
  return cx(styles.button, styles[variant], opts.size === 'sm' && styles.sm, opts.block && styles.block);
}
