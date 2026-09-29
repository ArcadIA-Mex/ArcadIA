import type { CSSProperties, HTMLAttributes } from 'react';
import { cx } from './cx';
import styles from './Layout.module.css';

type Gap = 1 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12;
const gapVar = (g: Gap) => `var(--space-${g})`;

export function Stack({ gap = 6, className, style, ...rest }: HTMLAttributes<HTMLDivElement> & { gap?: Gap }) {
  return <div className={cx(styles.stack, className)} style={{ gap: gapVar(gap), ...style }} {...rest} />;
}

export function Row({
  gap = 3,
  wrap = true,
  justify,
  align = 'center',
  className,
  style,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  gap?: Gap;
  wrap?: boolean;
  justify?: CSSProperties['justifyContent'];
  align?: CSSProperties['alignItems'];
}) {
  return (
    <div
      className={cx(styles.row, className)}
      style={{ gap: gapVar(gap), flexWrap: wrap ? 'wrap' : 'nowrap', justifyContent: justify, alignItems: align, ...style }}
      {...rest}
    />
  );
}

/** Responsive grid: as many columns of at least `min` px as fit. */
export function Grid({ min = 300, gap = 6, className, style, ...rest }: HTMLAttributes<HTMLDivElement> & { min?: number; gap?: Gap }) {
  return (
    <div
      className={cx(styles.grid, className)}
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))`, gap: gapVar(gap), ...style }}
      {...rest}
    />
  );
}

/** Two-pane layout: main content and a side panel that stacks below on narrow screens. */
export function Split({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(styles.split, className)} {...rest} />;
}

export function Muted({ className, ...rest }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cx(styles.muted, className)} {...rest} />;
}

/** Inline error for a form or action, announced to screen readers. Renders nothing when empty. */
export function FormError({ className, children, ...rest }: HTMLAttributes<HTMLParagraphElement>) {
  if (!children) return null;
  return (
    <p role="alert" className={cx(styles.formError, className)} {...rest}>
      {children}
    </p>
  );
}
