import type { ClassRow } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import styles from './profile.module.css';

const WEEK = [1, 2, 3, 4, 5] as const;

/** Weekly schedule, or a compact yesterday/today/tomorrow preview. */
export function WeeklySchedule({ classes, caption, empty, detail, preview = 'week' }: { classes: ClassRow[]; caption: string; empty: string; detail?: (c: ClassRow) => string | null; preview?: 'week' | 'three-day' }) {
  const { t, locale } = useI18n();
  const scheduled = classes.filter((c) => c.day_of_week !== null && c.day_of_week !== undefined && c.start_time);
  if (scheduled.length === 0) return <p className={styles.empty}>{empty}</p>;
  const days = preview === 'three-day'
    ? (() => {
      const today = new Date();
      today.setHours(12, 0, 0, 0);
      const relative = new Intl.RelativeTimeFormat(locale === 'es' ? 'es' : 'en', { numeric: 'auto' });
      const weekday = new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', { weekday: 'long' });
      return [-1, 0, 1].map((offset) => {
        const date = new Date(today);
        date.setDate(today.getDate() + offset);
        return { day: date.getDay(), label: `${relative.format(offset, 'day')} · ${weekday.format(date)}` };
      });
    })()
    : WEEK.map((day) => ({ day, label: t(`days.${day}`) }));
  return (
    <div className={`${styles.week} ${preview === 'three-day' ? styles.threeDay : ''}`} role="table" aria-label={caption}>
      {days.map(({ day, label }, index) => {
        const items = scheduled.filter((c) => c.day_of_week === day).sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? ''));
        return (
          <div key={`${day}-${index}`} className={styles.day} role="row">
            <p className={styles.dayName} role="rowheader">
              {label}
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
