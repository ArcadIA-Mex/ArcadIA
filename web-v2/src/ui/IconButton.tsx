import type { ButtonHTMLAttributes } from 'react';
import { cx } from './cx';
import styles from './Primitives.module.css';

export function IconButton({ label, className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button {...rest} type={type} aria-label={label} className={cx(styles.iconButton, className)} />;
}
