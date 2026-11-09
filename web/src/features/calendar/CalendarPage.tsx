import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ArrowRight, BookOpen, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, Clock, FileText, Layers, Plus } from 'lucide-react';
import type { TeacherAssignmentListItem } from '@/api';
import { teacher } from '@/api';
import { useAuth } from '@/auth';
import { gradeKey, intlLocale, useI18n } from '@/i18n';
import { EmptyState, QueryState, Select, TextField } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import type { CalendarItem } from './calendar';
import { calendarItems, classKey, mexicoDay, pendingReviews, shiftDay, weekStart } from './calendar';
import styles from './calendar.module.css';
import { useFeatureView } from '@/features/usage/useFeatureView';

type View = 'week' | 'month' | 'agenda';
const HOUR_PX = 72;
const DUE_MINUTES = 30;
const toMinutes = (time: string) => { const [h = 0, m = 0] = time.split(':').map(Number); return h * 60 + m; };
const firstOfMonth = (day: string) => `${day.slice(0, 7)}-01`;
const shiftMonth = (day: string, offset: number) => {
  const date = new Date(`${firstOfMonth(day)}T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
};

export function CalendarPage() {
  useFeatureView('calendar');
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const [now, setNow] = useState(Date.now);
  const [anchor, setAnchor] = useState(() => mexicoDay());
  const [view, setView] = useState<View>(() => (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 600px)').matches ? 'agenda' : 'week'));
  const [selectedClass, setSelectedClass] = useState('');
  const classes = useQuery({ queryKey: ['teacher', 'classes', 'calendar', user?.schoolId, user?.id], queryFn: teacher.classes, enabled: !!user });
  const assignments = useQuery({ queryKey: ['teacher', 'assignments', 'calendar', user?.schoolId, user?.id], queryFn: teacher.assignments, enabled: !!user });
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const today = mexicoDay(now);
  const start = weekStart(anchor);
  const formatDay = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(intlLocale(locale), { ...options, timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
  const cohortLabel = (item: { grade: number; group_name: string; subject: string }) => `${item.subject} · ${t(gradeKey(item.grade))} · ${item.group_name}`;
  const shortGroup = (item: { grade: number; group_name: string }) => `${t(gradeKey(item.grade))} · ${item.group_name}`;
  const dueDay = (item: TeacherAssignmentListItem) => (item.due_at == null ? null : mexicoDay(item.due_at * 1000));
  const loading = <p role="status">{t('calendar.loading')}</p>;

  return <TeacherFrame surface title={t('calendar.title')} subtitle={t('calendar.subtitle')} className={styles.page}>
    <QueryState query={classes} skeleton={loading}>{classRows => <QueryState query={assignments} skeleton={loading}>{assignmentRows => {
      const availableClasses = [...new Map([...classRows, ...assignmentRows].map(item => [classKey(item), item])).entries()];
      const activeClass = availableClasses.some(([key]) => key === selectedClass) ? selectedClass : '';
      const reviews = pendingReviews(assignmentRows, activeClass);
      const undated = assignmentRows.filter(item => item.due_at == null && (!activeClass || classKey(item) === activeClass));
      const unscheduled = classRows.filter(item => (item.day_of_week == null || !item.start_time || !item.end_time) && (!activeClass || classKey(item) === activeClass));
      const thisWeek = calendarItems(classRows, assignmentRows, weekStart(today), activeClass);
      const upcoming = [...new Map(assignmentRows.map(item => [item.id, item])).values()]
        .filter(item => item.due_at != null && item.due_at * 1000 >= now && (!activeClass || classKey(item) === activeClass))
        .sort((a, b) => a.due_at! - b.due_at!).slice(0, 3);
      const pendingTotal = reviews.reduce((sum, item) => sum + item.pending_count, 0);

      const isMonth = view === 'month';
      const monthStart = firstOfMonth(anchor);
      const title = isMonth
        ? formatDay(monthStart, { month: 'long', year: 'numeric' })
        : `${formatDay(start, { day: 'numeric', month: 'short' })} – ${formatDay(shiftDay(start, 6), { day: 'numeric', month: 'short', year: 'numeric' })}`;
      const weekItems = calendarItems(classRows, assignmentRows, start, activeClass);

      return <div className={styles.layout}>
        <div className={styles.side}>
          <section className={styles.todayCard} aria-labelledby="calendar-today-title">
            <header>
              <div><h2 id="calendar-today-title">{t('calendar.today')}</h2><p><time dateTime={today}>{formatDay(today, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</time></p></div>
              <CalendarDays size={24} aria-hidden="true" />
            </header>
            <ul>
              <li><a href="#calendar-review-title"><FileText size={20} aria-hidden="true" /><strong>{pendingTotal}</strong><span>{t('calendar.toReviewShort')}</span><ArrowRight size={18} aria-hidden="true" /></a></li>
              <li><Link to="/docente/tareas"><ClipboardCheck size={20} aria-hidden="true" /><strong>{thisWeek.filter(item => item.kind === 'due').length}</strong><span>{t('calendar.dueThisWeek')}</span><ArrowRight size={18} aria-hidden="true" /></Link></li>
              <li><Link to="/docente/clases"><Layers size={20} aria-hidden="true" /><strong>{thisWeek.filter(item => item.kind === 'class' && item.day === today).length}</strong><span>{t('calendar.classesToday')}</span><ArrowRight size={18} aria-hidden="true" /></Link></li>
            </ul>
          </section>
          <section className={styles.card} aria-labelledby="calendar-upcoming-title">
            <h2 id="calendar-upcoming-title" className={styles.cardTitle}><Clock size={24} aria-hidden="true" />{t('calendar.upcoming')}</h2>
            {upcoming.length === 0 ? <p className={styles.muted}>{t('calendar.upcomingEmpty')}</p> : <ul className={styles.upcoming}>{upcoming.map(item => <li key={item.id}>
              <Link to={`/docente/tareas/${encodeURIComponent(item.id)}`}>
                <span className={styles.dateChip}>{formatDay(dueDay(item)!, { day: 'numeric', month: 'short' })}</span>
                <span><strong>{item.title}</strong><span>{cohortLabel(item)}</span></span>
              </Link>
            </li>)}</ul>}
            <Link to="/docente/tareas" className={styles.softButton}>{t('calendar.viewDeadlines')}<ArrowRight size={18} aria-hidden="true" /></Link>
          </section>
        </div>

        <section className={styles.main} aria-labelledby="calendar-week-title">
          <div className={styles.toolbar}>
            <div className={styles.segmented} role="group" aria-label={t('calendar.views')}>
              {(['week', 'month', 'agenda'] as const).map(v => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{t(`calendar.view_${v}`)}</button>)}
            </div>
            <nav className={styles.rangeNav} aria-label={t('calendar.weekNavigation')}>
              <button type="button" className={styles.iconButton} disabled={isMonth ? monthStart <= '1900-02-01' : start <= '1900-01-08'} aria-label={t(isMonth ? 'calendar.prevMonth' : 'calendar.previous')} onClick={() => setAnchor(isMonth ? shiftMonth(anchor, -1) : shiftDay(anchor, -7))}><ChevronLeft size={20} /></button>
              <h2 id="calendar-week-title" aria-live="polite">{title}</h2>
              <button type="button" className={styles.iconButton} disabled={isMonth ? monthStart >= '9998-11-01' : start >= '9998-12-24'} aria-label={t(isMonth ? 'calendar.nextMonth' : 'calendar.next')} onClick={() => setAnchor(isMonth ? shiftMonth(anchor, 1) : shiftDay(anchor, 7))}><ChevronRight size={20} /></button>
              <button type="button" className={styles.todayButton} onClick={() => { const current = Date.now(); setNow(current); setAnchor(mexicoDay(current)); }}>{t('calendar.today')}</button>
            </nav>
            <AddMenu />
          </div>
          <div className={styles.subbar}>
            <TextField type="date" label={t('calendar.date')} value={anchor} min="1900-01-01" max="9998-12-31" onChange={event => {
              const day = event.target.value;
              if (/^(19|[2-9]\d)\d{2}-\d{2}-\d{2}$/.test(day) && day <= '9998-12-31') setAnchor(day);
            }} />
            <Select label={t('calendar.class')} value={activeClass} onChange={event => setSelectedClass(event.target.value)} options={[{ value: '', label: t('calendar.allClasses') }, ...availableClasses.map(([value, item]) => ({ value, label: cohortLabel(item) }))]} />
            <a className={styles.jump} href="#calendar-review-title">{t('calendar.jumpReviews')}</a>
          </div>
          <p className={styles.muted}>{t('calendar.timezone')}</p>
          {view === 'week' && <WeekGrid start={start} today={today} items={weekItems} formatDay={formatDay} shortGroup={shortGroup} />}
          {view === 'month' && <MonthGrid monthStart={monthStart} today={today} formatDay={formatDay} itemsFor={(weekFirst) => calendarItems(classRows, assignmentRows, weekFirst, activeClass)} />}
          {view === 'agenda' && <Agenda start={start} today={today} items={weekItems} formatDay={formatDay} cohortLabel={cohortLabel} />}
          {view !== 'month' && !weekItems.length && <p className={styles.notice}>{t('calendar.emptyWeek')}</p>}
        </section>

        <aside className={styles.card} aria-labelledby="calendar-review-title">
          <h2 id="calendar-review-title" tabIndex={-1} className={styles.cardTitle}><CheckCircle2 size={24} aria-hidden="true" />{t('calendar.reviewTitle')}</h2>
          <p className={styles.reviewCount} aria-live="polite">{t('calendar.reviewCount', { count: pendingTotal })}</p>
          {!reviews.length ? <EmptyState title={t('calendar.reviewEmpty')} /> : <ul className={styles.reviewList}>{reviews.map(item => {
            const day = dueDay(item);
            const overdue = day != null && day < today;
            return <li key={item.id}>
              <Link to={`/docente/tareas/${encodeURIComponent(item.id)}`}>
                <span className={styles.reviewIcon} aria-hidden="true"><FileText size={18} /></span>
                <span className={styles.reviewBody}>
                  <strong>{item.title}</strong>
                  <span>{cohortLabel(item)}</span>
                  <span className={overdue || (day != null && day <= shiftDay(today, 3)) ? styles.dueSoon : styles.dueLater}>{day ? t('calendar.dueOn', { date: formatDay(day, { day: 'numeric', month: 'short' }) }) : t('calendar.noDueDate')}</span>
                </span>
                <span className={styles.pending}>{t('calendar.reviewCount', { count: item.pending_count })}</span>
              </Link>
            </li>;
          })}</ul>}
          {(undated.length > 0 || unscheduled.length > 0) && <div className={styles.missingDates}><CalendarDays size={20} aria-hidden="true" /><div><h3>{t('calendar.missingDates')}</h3>
            {undated.length > 0 && <p>{t('calendar.undated', { count: undated.length })} <Link to="/docente/tareas">{t('calendar.viewAssignments')}</Link></p>}
            {unscheduled.length > 0 && <p>{t('calendar.unscheduled', { count: unscheduled.length })} <Link to="/docente/clases">{t('calendar.viewClasses')}</Link></p>}
          </div></div>}
          <Link to="/docente/tareas/nueva" className={styles.softButton}><Plus size={18} aria-hidden="true" />{t('calendar.addAssignment')}</Link>
        </aside>
      </div>;
    }}</QueryState>}</QueryState>
  </TeacherFrame>;
}

function AddMenu() {
  const { t } = useI18n();
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent | KeyboardEvent) => {
      const el = ref.current;
      if (!el?.open) return;
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !el.contains(event.target as Node)) {
        el.open = false;
        if (event instanceof KeyboardEvent) el.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', close); };
  }, []);
  return <details ref={ref} className={styles.addMenu}>
    <summary><Plus size={18} aria-hidden="true" />{t('calendar.add')}</summary>
    <ul>
      <li><Link to="/docente/tareas/nueva">{t('calendar.addAssignment')}</Link></li>
      <li><Link to="/docente/quizzes/nuevo">{t('calendar.addQuiz')}</Link></li>
      <li><Link to="/docente/actividades/nueva">{t('calendar.addActivity')}</Link></li>
    </ul>
  </details>;
}

type FormatDay = (day: string, options: Intl.DateTimeFormatOptions) => string;

function EventLink({ item, compact = false, sub }: { item: CalendarItem; compact?: boolean; sub?: string }) {
  const { t } = useI18n();
  const Icon = item.kind === 'class' ? BookOpen : FileText;
  return <Link to={item.href} className={`${styles.event} ${item.kind === 'class' ? styles.eventClass : styles.eventDue} ${compact ? styles.eventCompact : ''}`}>
    <Icon size={compact ? 14 : 16} aria-hidden="true" className={styles.eventIcon} />
    <span className={styles.eventText}>
      <span className={styles.eventTime}>{item.time}{item.endTime && ` – ${item.endTime}`}</span>
      <span className="sr-only">{t(item.kind === 'class' ? 'calendar.scheduledClass' : 'calendar.due')}</span>
      <strong className={styles.eventTitle}>{item.title}</strong>
      {sub && <span className={styles.eventSub}>{sub}</span>}
    </span>
  </Link>;
}

function WeekGrid({ start, today, items, formatDay, shortGroup }: { start: string; today: string; items: CalendarItem[]; formatDay: FormatDay; shortGroup: (item: { grade: number; group_name: string }) => string }) {
  const { t } = useI18n();
  const week = Array.from({ length: 7 }, (_, i) => shiftDay(start, i));
  const days = week.filter((day, i) => i < 5 || items.some(item => item.day === day));
  const span = (item: CalendarItem) => { const s = toMinutes(item.time); return [s, item.endTime ? toMinutes(item.endTime) : s + DUE_MINUTES] as const; };
  const ranges = items.map(span);
  const firstHour = Math.min(8, ...ranges.map(([s]) => Math.floor(s / 60)));
  const lastHour = Math.max(15, ...ranges.map(([, e]) => Math.ceil(e / 60)));
  const hours = Array.from({ length: lastHour - firstHour }, (_, i) => firstHour + i);
  const height = hours.length * HOUR_PX;

  return <div className={styles.gridScroll} tabIndex={0} role="region" aria-label={t('calendar.weekGrid')}>
    <div className={styles.weekGrid} style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(96px, 1fr))` }}>
      <div className={styles.corner} aria-hidden="true" />
      {days.map(day => <div key={day} className={`${styles.dayHead} ${day === today ? styles.isToday : ''}`} aria-hidden="true">
        <strong>{formatDay(day, { weekday: 'short' })}</strong><span>{formatDay(day, { day: 'numeric', month: 'short' })}</span>
      </div>)}
      <div className={styles.hourCol} style={{ height }} aria-hidden="true">
        {hours.map((h, i) => <span key={h} style={{ top: i * HOUR_PX }}>{String(h).padStart(2, '0')}:00</span>)}
      </div>
      {days.map(day => {
        const dayItems = items.filter(item => item.day === day);
        const laneEnds: number[] = [];
        const placed = dayItems.map(item => {
          const [s, e] = span(item);
          let lane = laneEnds.findIndex(end => end <= s);
          if (lane === -1) { lane = laneEnds.length; laneEnds.push(e); } else laneEnds[lane] = e;
          return { item, s, e, lane };
        });
        const lanes = Math.max(1, laneEnds.length);
        return <section key={day} className={`${styles.dayCol} ${day === today ? styles.isToday : ''}`} style={{ height, backgroundSize: `100% ${HOUR_PX}px` }} aria-label={formatDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}>
          {placed.length > 0 && <ul>{placed.map(({ item, s, e, lane }) => <li key={item.id} style={{ top: (s - firstHour * 60) / 60 * HOUR_PX + 2, height: Math.max(56, (e - s) / 60 * HOUR_PX - 4), left: `calc(${lane / lanes * 100}% + 4px)`, width: `calc(${100 / lanes}% - 8px)` }}>
            <EventLink item={item} sub={item.kind === 'class' ? undefined : shortGroup(item.cohort)} />
          </li>)}</ul>}
        </section>;
      })}
    </div>
  </div>;
}

function MonthGrid({ monthStart, today, formatDay, itemsFor }: { monthStart: string; today: string; formatDay: FormatDay; itemsFor: (weekFirst: string) => CalendarItem[] }) {
  const { t } = useI18n();
  const month = monthStart.slice(0, 7);
  const weeks: string[] = [];
  for (let w = weekStart(monthStart); w.slice(0, 7) <= month; w = shiftDay(w, 7)) weeks.push(w);
  const items = weeks.flatMap(itemsFor);
  const head = Array.from({ length: 7 }, (_, i) => shiftDay(weeks[0]!, i));
  return <div className={styles.month}>
    <div className={styles.monthHead} aria-hidden="true">{head.map(day => <span key={day}>{formatDay(day, { weekday: 'short' })}</span>)}</div>
    <ol className={styles.monthGrid}>
      {weeks.flatMap(w => Array.from({ length: 7 }, (_, i) => shiftDay(w, i))).map(day => {
        const dayItems = items.filter(item => item.day === day);
        const outside = day.slice(0, 7) !== month;
        return <li key={day} className={`${styles.monthCell} ${outside ? styles.outside : ''} ${day === today ? styles.isToday : ''}`}>
          <h3><time dateTime={day} aria-label={formatDay(day, { weekday: 'long', day: 'numeric', month: 'long' })} aria-current={day === today ? 'date' : undefined}>{Number(day.slice(8))}</time></h3>
          {dayItems.length > 0 && <ul>
            {dayItems.slice(0, 3).map(item => <li key={item.id}><EventLink item={item} compact /></li>)}
            {dayItems.length > 3 && <li className={styles.more}>{t('calendar.more', { count: dayItems.length - 3 })}</li>}
          </ul>}
        </li>;
      })}
    </ol>
  </div>;
}

function Agenda({ start, today, items, formatDay, cohortLabel }: { start: string; today: string; items: CalendarItem[]; formatDay: FormatDay; cohortLabel: (item: CalendarItem['cohort']) => string }) {
  const { t } = useI18n();
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(start, i));
  return <ol className={styles.agenda}>
    {days.map(day => <li key={day}>
      <h3 className={styles.agendaDay}><time dateTime={day} aria-current={day === today ? 'date' : undefined}>{formatDay(day, { weekday: 'long', day: 'numeric', month: 'short' })}</time>{day === today && <span className={styles.todayPill}>{t('calendar.today')}</span>}</h3>
      {items.some(item => item.day === day)
        ? <ul>{items.filter(item => item.day === day).map(item => <li key={item.id}><EventLink item={item} sub={cohortLabel(item.cohort)} /></li>)}</ul>
        : <p className={styles.muted}>{t('calendar.noEvents')}</p>}
    </li>)}
  </ol>;
}
