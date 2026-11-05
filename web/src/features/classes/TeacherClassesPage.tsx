import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, CalendarDays, ChevronRight, Users } from 'lucide-react';
import type { ClassRow } from '@/api';
import { teacher } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import { EmptyState, QueryState } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import styles from './classes.module.css';

const WEEK = [1, 2, 3, 4, 5] as const;
type WeekDay = (typeof WEEK)[number];
const HOUR_PX = 96;

const toMinutes = (time: string) => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return h * 60 + m;
};
const isScheduled = (c: ClassRow): c is ClassRow & { day_of_week: number; start_time: string; end_time: string } =>
  c.day_of_week !== null && c.day_of_week !== undefined && Boolean(c.start_time) && Boolean(c.end_time);

export function TeacherClassesPage() {
  const { t } = useI18n();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const dayShort = (day: number) => t(`tclass.daysShort.${day}` as 'tclass.daysShort.1');

  return (
    <TeacherFrame surface title={t('tclass.title')} subtitle={t('tclass.subtitle')} className={styles.page}>
      <QueryState query={classes}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title={t('tclass.empty')} text={t('tclass.emptyText')} />
          ) : (
            <div className={styles.classLayout}>
              <div className={styles.main}>
                <nav className={styles.tabs} aria-label={t('tclass.tabsLabel')}>
                  <Link to="/docente/clases" aria-current="page" className={styles.tabActive}>{t('tclass.tabClasses')}</Link>
                  <Link to="/docente/tareas" className={styles.tab}>{t('tclass.tabAssignments')}</Link>
                </nav>
                <ul className={styles.cards}>
                  {rows.map((c) => (
                    <li key={c.id}>
                      <Link to={`/docente/clases/${c.id}`} className={styles.classCard}>
                        <span className={styles.cardTop}>
                          <span className={styles.bookIcon} aria-hidden="true"><BookOpen size={26} strokeWidth={1.8} /></span>
                          <span className={styles.cardCopy}>
                            <span className={styles.cardMeta}>{t(gradeKey(c.grade))} · {c.group_name}</span>
                            <span className={styles.classTitle}>{c.subject}</span>
                          </span>
                          <span className={styles.chevron} aria-hidden="true"><ChevronRight size={18} /></span>
                        </span>
                        <span className={styles.cardFooter}>
                          <span><Users size={18} aria-hidden="true" />{c.student_count === 1 ? t('tclass.cardOne') : t('tclass.card', { students: c.student_count })}</span>
                          <span className={styles.footerDivider} aria-hidden="true" />
                          <span><CalendarDays size={18} aria-hidden="true" />{isScheduled(c) ? `${dayShort(c.day_of_week)} ${c.start_time} – ${c.end_time}` : t('classesAdmin.noSchedule')}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <DaySchedule classes={rows} dayShort={dayShort} />
            </div>
          )
        }
      </QueryState>
    </TeacherFrame>
  );
}

function DaySchedule({ classes, dayShort }: { classes: ClassRow[]; dayShort: (day: number) => string }) {
  const { t } = useI18n();
  const scheduled = classes.filter(isScheduled);
  const today = new Date().getDay();
  const firstWithClasses = WEEK.find((day) => scheduled.some((c) => c.day_of_week === day)) ?? 1;
  const [day, setDay] = useState<WeekDay>((WEEK as readonly number[]).includes(today) ? (today as WeekDay) : firstWithClasses);

  const items = scheduled.filter((c) => c.day_of_week === day).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const starts = scheduled.map((c) => toMinutes(c.start_time));
  const ends = scheduled.map((c) => toMinutes(c.end_time));
  const firstHour = starts.length ? Math.floor(Math.min(...starts) / 60) : 8;
  const lastHour = Math.max(firstHour + 3, ends.length ? Math.ceil(Math.max(...ends) / 60) : 11);
  const hours = Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i);

  return (
    <aside className={styles.schedule} aria-labelledby="my-schedule-title">
      <h2 id="my-schedule-title" className={styles.scheduleTitle}><CalendarDays size={26} aria-hidden="true" />{t('tclass.mySchedule')}</h2>
      <div className={styles.dayTabs} role="group" aria-label={t('tclass.mySchedule')}>
        {WEEK.map((d) => (
          <button key={d} type="button" aria-pressed={d === day} aria-label={t(`days.${d}` as 'days.1')} className={d === day ? styles.dayActive : styles.dayTab} onClick={() => setDay(d)}>
            {dayShort(d)}
          </button>
        ))}
      </div>
      {scheduled.length === 0 ? <p className={styles.scheduleEmpty}>{t('profile.noSchedule')}</p> : (
        <div className={styles.timeline} style={{ height: (hours.length - 1) * HOUR_PX + 24 }}>
          {hours.map((h, i) => (
            <div key={h} className={styles.hourRow} style={{ top: i * HOUR_PX }} aria-hidden="true">
              <span>{String(h).padStart(2, '0')}:00</span>
            </div>
          ))}
          {items.length === 0 && <p className={styles.dayEmpty}>{t('tclass.noClassesDay')}</p>}
          <ol className={styles.events} aria-label={t(`days.${day}` as 'days.1')}>
            {items.map((c) => {
              const top = (toMinutes(c.start_time) - firstHour * 60) / 60 * HOUR_PX;
              const height = Math.max(64, (toMinutes(c.end_time) - toMinutes(c.start_time)) / 60 * HOUR_PX - 8);
              return (
                <li key={c.id} style={{ top: top + 4, height }}>
                  <Link to={`/docente/clases/${c.id}`} className={styles.event}>
                    <BookOpen size={22} strokeWidth={1.8} aria-hidden="true" />
                    <span>
                      <strong>{c.subject}</strong>
                      <span>{t(gradeKey(c.grade))} · {c.group_name}</span>
                      <span className="sr-only">{c.start_time}–{c.end_time}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </aside>
  );
}
