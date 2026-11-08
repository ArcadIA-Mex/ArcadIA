import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ArrowLeft, ArrowRight, CalendarDays, RefreshCw } from 'lucide-react';
import { teacher } from '@/api';
import { useAuth } from '@/auth';
import { gradeKey, intlLocale, useI18n } from '@/i18n';
import { Button, EmptyState, QueryState, Select, TextField } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { calendarItems, classKey, mexicoDay, pendingReviews, shiftDay, weekStart } from './calendar';
import styles from './calendar.module.css';
import { useFeatureView } from '@/features/usage/useFeatureView';

export function CalendarPage() {
  useFeatureView('calendar');
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const [now, setNow] = useState(Date.now);
  const [start, setStart] = useState(() => weekStart(mexicoDay()));
  const [selectedClass, setSelectedClass] = useState('');
  const classes = useQuery({ queryKey: ['teacher', 'classes', 'calendar', user?.schoolId, user?.id], queryFn: teacher.classes, enabled: !!user });
  const assignments = useQuery({ queryKey: ['teacher', 'assignments', 'calendar', user?.schoolId, user?.id], queryFn: teacher.assignments, enabled: !!user });
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const today = mexicoDay(now);
  const formatDay = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(intlLocale(locale), { ...options, timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
  const cohortLabel = (item: { grade: number; group_name: string; subject: string }) => `${item.subject} · ${t(gradeKey(item.grade))} · ${item.group_name}`;
  return <TeacherFrame surface title={t('calendar.title')} subtitle={t('calendar.subtitle')}>
    <p className={styles.timezone}>{t('calendar.timezone')}</p>
    <QueryState query={classes} skeleton={<p role="status">{t('calendar.loading')}</p>}>{classRows => <QueryState query={assignments} skeleton={<p role="status">{t('calendar.loading')}</p>}>{assignmentRows => {
      const availableClasses = [...new Map([...classRows, ...assignmentRows].map(item => [classKey(item), item])).entries()];
      const activeClass = availableClasses.some(([key]) => key === selectedClass) ? selectedClass : '';
      const items = calendarItems(classRows, assignmentRows, start, activeClass);
      const reviews = pendingReviews(assignmentRows, activeClass);
      const undated = assignmentRows.filter(item => item.due_at == null && (!activeClass || classKey(item) === activeClass));
      const unscheduled = classRows.filter(item => (item.day_of_week == null || !item.start_time || !item.end_time) && (!activeClass || classKey(item) === activeClass));
      const days = Array.from({ length: 7 }, (_, i) => shiftDay(start, i));
      return <>
        <div className={styles.filters}>
          <TextField type="date" label={t('calendar.date')} value={start} min="1900-01-01" max="9998-12-31" onChange={event => {
            const day = event.target.value;
            if (/^(19|[2-9]\d)\d{2}-\d{2}-\d{2}$/.test(day) && day <= '9998-12-31') setStart(weekStart(day));
          }} />
          <Select label={t('calendar.class')} value={activeClass} onChange={event => setSelectedClass(event.target.value)} options={[{ value: '', label: t('calendar.allClasses') }, ...availableClasses.map(([value, item]) => ({ value, label: cohortLabel(item) }))]} />
          <Button variant="secondary" icon={<RefreshCw size={16} />} loading={classes.isFetching || assignments.isFetching} onClick={() => { setNow(Date.now()); void classes.refetch(); void assignments.refetch(); }}>{t('calendar.refresh')}</Button>
          <a className={styles.jump} href="#calendar-review-title">{t('calendar.jumpReviews')}</a>
        </div>
        <div className={styles.columns}>
          <section className={styles.agenda} aria-labelledby="calendar-week-title">
            <div className={styles.weekHeader}>
              <h2 id="calendar-week-title" aria-live="polite">{formatDay(start, { day: 'numeric', month: 'short', year: 'numeric' })} — {formatDay(days[6]!, { day: 'numeric', month: 'short', year: 'numeric' })}</h2>
              <nav className={styles.weekControls} aria-label={t('calendar.weekNavigation')}>
                <Button variant="secondary" disabled={start <= '1900-01-08'} aria-label={t('calendar.previous')} icon={<ArrowLeft size={18} />} onClick={() => setStart(shiftDay(start, -7))} />
                <Button variant="secondary" onClick={() => { const current = Date.now(); setNow(current); setStart(weekStart(mexicoDay(current))); }}>{t('calendar.today')}</Button>
                <Button variant="secondary" disabled={start >= '9998-12-24'} aria-label={t('calendar.next')} icon={<ArrowRight size={18} />} onClick={() => setStart(shiftDay(start, 7))} />
              </nav>
            </div>
            {!items.length && <p className={styles.notice}>{t('calendar.emptyWeek')}</p>}
            <ol className={styles.days}>
              {days.map(day => <li key={day} className={styles.day}>
                <h3 className={styles.dayHeading}><time dateTime={day} aria-current={day === today ? 'date' : undefined}>{formatDay(day, { weekday: 'long', day: 'numeric', month: 'short' })}</time>{day === today && <span className={styles.today}>{t('calendar.today')}</span>}</h3>
                {items.some(item => item.day === day) ? <ul className={styles.events}>{items.filter(item => item.day === day).map(item => <li key={item.id}>
                  <Link to={item.href} className={styles.event}>
                    <span className={styles.eventTime}>{item.time}{item.endTime && `–${item.endTime}`}</span>
                    <span className={styles.eventBody}><span className={styles.eventKind}>{t(item.kind === 'class' ? 'calendar.scheduledClass' : 'calendar.due')}</span><strong>{item.title}</strong><span>{cohortLabel(item.cohort)}</span></span>
                    <ArrowRight size={18} aria-hidden="true" />
                  </Link>
                </li>)}</ul> : <p className={styles.noEvents}>{t('calendar.noEvents')}</p>}
              </li>)}
            </ol>
          </section>
          <aside className={styles.reviews} aria-labelledby="calendar-review-title">
            <h2 id="calendar-review-title" tabIndex={-1}>{t('calendar.reviewTitle')}</h2>
            <p className={styles.scope}>{t('calendar.reviewScope')}</p>
            <p className={styles.reviewCount} aria-live="polite">{t('calendar.reviewCount', { count: reviews.reduce((sum, item) => sum + item.pending_count, 0) })}</p>
            {!reviews.length ? <EmptyState title={t('calendar.reviewEmpty')} /> : <ul className={styles.reviewList}>{reviews.map(item => <li key={item.id}>
              <Link to={`/docente/tareas/${encodeURIComponent(item.id)}`}><strong>{item.title}</strong><span>{cohortLabel(item)}</span><span className={styles.pending}>{t('calendar.reviewCount', { count: item.pending_count })}</span></Link>
            </li>)}</ul>}
            {(undated.length > 0 || unscheduled.length > 0) && <div className={styles.missingDates}><CalendarDays size={22} aria-hidden="true" /><h3>{t('calendar.missingDates')}</h3>
              {undated.length > 0 && <p>{t('calendar.undated', { count: undated.length })} <Link to="/docente/tareas">{t('calendar.viewAssignments')}</Link></p>}
              {unscheduled.length > 0 && <p>{t('calendar.unscheduled', { count: unscheduled.length })} <Link to="/docente/clases">{t('calendar.viewClasses')}</Link></p>}
            </div>}
          </aside>
        </div>
      </>;
    }}</QueryState>}</QueryState>
  </TeacherFrame>;
}
