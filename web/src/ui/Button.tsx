import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { forwardRef } from 'react';
import { cx } from './cx';
import styles from './Button.module.css';
import { CLICK_THROTTLE_MS, useThrottleGate } from './useThrottledCallback';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  block?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  /**
   * Clicks within this many ms of the last accepted one are dropped, so a double
   * click can't send a form or run an action twice. 0 turns it off.
   */
  throttleMs?: number;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', block, loading, icon, disabled, children, className, type = 'button', throttleMs = CLICK_THROTTLE_MS, onClick, onKeyDown, ...rest },
  ref,
) {
  const pass = useThrottleGate(throttleMs);
  return (
    <button
      ref={ref}
      type={type}
      className={cx(styles.button, styles[variant], size === 'sm' && styles.sm, block && styles.block, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
      onClick={(e) => {
        // preventDefault also stops a submit button from sending its form again.
        if (!pass()) { e.preventDefault(); return; }
        onClick?.(e);
      }}
      onKeyDown={(e) => {
        // Holding Enter on a focused button repeats the key, and each repeat clicks:
        // only the first press counts.
        if (e.repeat && e.key === 'Enter') e.preventDefault();
        onKeyDown?.(e);
      }}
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
