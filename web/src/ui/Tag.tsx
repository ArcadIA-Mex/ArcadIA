import type { HTMLAttributes } from 'react';
import { cx } from './cx';
import styles from './Primitives.module.css';

export function Tag({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span {...props} className={cx(styles.tag, className)} />;
}
