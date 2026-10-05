import type { ReactNode } from 'react';
import type { Tint } from './Surface';
import { IconBox } from './Surface';
import styles from './StatCard.module.css';

/** Figma StatCard (145:134): tinted icon, big number, overline, description. */
export function StatCard({
  icon,
  tint,
  value,
  label,
  description,
}: {
  icon: ReactNode;
  tint: Tint;
  value: ReactNode;
  label: string;
  description?: string;
}) {
  return (
    <div className={styles.card}>
      <IconBox tint={tint}>{icon}</IconBox>
      <div className={styles.text}>
        <p className={styles.value}>{value}</p>
        <p className={styles.label}>{label}</p>
        {description && <p className={styles.description}>{description}</p>}
      </div>
    </div>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}

/** Horizontal bar for simple distributions (0–1). */
export function Meter({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className={styles.meter} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}
