import type { ClassRow } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import styles from './profile.module.css';

const WEEK = [1, 2, 3, 4, 5] as const;

/** Monday–Friday grid of classes (stacks by day on narrow screens). */
export function WeeklySchedule({ classes, caption, empty, detail }: { classes: ClassRow[]; caption: string; empty: string; detail?: (c: ClassRow) => string | null }) {
  const { t } = useI18n();
  const scheduled = classes.filter((c) => c.day_of_week !== null && c.day_of_week !== undefined && c.start_time);
  if (scheduled.length === 0) return <p className={styles.empty}>{empty}</p>;
  return (
    <div className={styles.week} role="table" aria-label={caption}>
      {WEEK.map((day) => {
        const items = scheduled.filter((c) => c.day_of_week === day).sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? ''));
        return (
          <div key={day} className={styles.day} role="row">
            <p className={styles.dayName} role="rowheader">
              {t(`days.${day}`)}
            </p>
            <div role="cell" className={styles.slots}>
              {items.length === 0 ? (
                <span className={styles.none}>—</span>
              ) : (
                items.map((c) => (
                  <div key={c.id} className={styles.slot}>
                    <span className={styles.time}>
                      {c.start_time}–{c.end_time}
                    </span>
                    <strong>{c.subject}</strong>
                    <span className={styles.meta}>{detail?.(c) ?? `${t(gradeKey(c.grade))} · ${c.group_name}`}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
