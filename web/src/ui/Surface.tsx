import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';
import styles from './Surface.module.css';

export function Card({ flat, className, ...rest }: HTMLAttributes<HTMLElement> & { flat?: boolean }) {
  return <section className={cx(styles.card, flat && styles.cardFlat, className)} {...rest} />;
}

export function CardHeader({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.cardHeader}>
      <h2 className={styles.cardTitle}>{title}</h2>
      {action}
    </div>
  );
}

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export function Badge({ tone = 'neutral', icon, children }: { tone?: Tone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={cx(styles.badge, styles[tone])}>
      {icon}
      {children}
    </span>
  );
}

export type Tint = 'sage' | 'lavender' | 'coral' | 'yellow' | 'mint' | 'cream';

const TINT_VAR: Record<Tint, string> = {
  sage: 'var(--color-tint-sage)',
  lavender: 'var(--color-tint-lavender)',
  coral: 'var(--color-tint-coral)',
  yellow: 'var(--color-tint-yellow)',
  mint: 'var(--color-tint-mint)',
  cream: 'var(--color-cream)',
};

/** Tinted rounded square that holds an icon (Figma tool and stat cards). */
export function IconBox({ tint = 'sage', large, children }: { tint?: Tint; large?: boolean; children: ReactNode }) {
  return (
    <span className={cx(styles.iconBox, large && styles.iconBoxLg)} style={{ background: TINT_VAR[tint] }} aria-hidden>
      {children}
    </span>
  );
}

export function PageHeader({
  overline,
  title,
  subtitle,
  actions,
  plain,
}: {
  overline?: string;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Skips the mint band (headers nested in cards). */
  plain?: boolean;
}) {
  return (
    <header className={cx(styles.pageHeader, !plain && styles.pageHeaderBand)}>
      <div>
        {overline && <p className={styles.overline}>{overline}</p>}
        <h1 className={styles.pageTitle}>{title}</h1>
        {subtitle && <p className={styles.pageSubtitle}>{subtitle}</p>}
      </div>
      {actions}
    </header>
  );
}

export function Skeleton({ width = '100%', height = 16 }: { width?: number | string; height?: number | string }) {
  return <span className={styles.skeleton} style={{ width, height }} aria-hidden />;
}

export function Spinner({ label }: { label: string }) {
  return (
    <span role="status" aria-live="polite">
      <span className={styles.spinner} aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function CenteredSpinner({ label }: { label: string }) {
  return (
    <div className={styles.center}>
      <Spinner label={label} />
    </div>
  );
}

/** Left-aligned placeholder where content will appear, with one action. */
export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className={styles.state}>
      <h2 className={styles.stateTitle}>{title}</h2>
      {text && <p className={styles.stateText}>{text}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className={cx(styles.state, styles.stateError)} role="alert">
      <h2 className={styles.stateTitle}>{title}</h2>
      {text && <p className={styles.stateText}>{text}</p>}
      {action}
    </div>
  );
}
