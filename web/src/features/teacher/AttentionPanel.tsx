import { useMemo } from 'react';
import { Link } from 'react-router';
import { useQueries } from '@tanstack/react-query';
import { ClipboardCheck, UserRoundX } from 'lucide-react';
import { teacher as apiTeacher } from '@/api';
import type { TeacherAssignment, TeacherClass } from '@/api/teacher';
import { gradeKey, useI18n } from '@/i18n';
import s from './attention.module.css';

const WEEK = 7 * 24 * 60 * 60;

/** "Necesita tu atención": submissions to review and students with no activity this week, across the teacher's classes. */
export function AttentionPanel({ classes, assignments, now }: { classes: TeacherClass[]; assignments: TeacherAssignment[]; now: number }) {
  const { t, locale } = useI18n();
  const es = locale === 'es';
  const groups = useMemo(() => [...new Map(classes.map((c) => [`${c.grade}-${c.group_name}`, c])).values()].slice(0, 6), [classes]);
  const rosters = useQueries({
    queries: groups.map((c) => ({ queryKey: ['teacher', 'students', c.grade, c.group_name], queryFn: () => apiTeacher.students(c.grade, c.group_name) })),
  });
  const toReview = useMemo(() => assignments.filter((a) => (a.pending_count ?? 0) > 0).sort((a, b) => (b.pending_count ?? 0) - (a.pending_count ?? 0)), [assignments]);
  const inactive = useMemo(() => rosters.flatMap((r, i) => (r.data ?? [])
    .map((st) => ({ ...st, seen: st.last_seen === undefined ? st.last_activity : st.last_seen, group: groups[i]! }))
    .filter((st) => st.seen === null || now - st.seen > WEEK)), [rosters, groups, now]);
  const loading = rosters.some((r) => r.isPending);
  const pendingTotal = toReview.reduce((sum, a) => sum + (a.pending_count ?? 0), 0);

  return <section className={s.panel} aria-labelledby="attention-title">
    <div className={s.head}>
      <h2 id="attention-title">{es ? 'Necesita tu atención' : 'Needs your attention'}</h2>
      {!loading && toReview.length === 0 && inactive.length === 0 && <span className={s.allClear}>{es ? 'Todo al día' : 'All caught up'}</span>}
    </div>
    <div className={s.columns}>
      <div className={s.column}>
        <h3><ClipboardCheck size={18} aria-hidden="true" /> {es ? `Por revisar (${pendingTotal})` : `To review (${pendingTotal})`}</h3>
        {toReview.length === 0 ? <p className={s.empty}>{es ? 'No hay entregas pendientes.' : 'No submissions waiting.'}</p> : <ul>
          {toReview.slice(0, 4).map((a) => <li key={a.id}><Link to={`/docente/tareas/${encodeURIComponent(a.id)}`}>
            <strong>{a.title}</strong>
            <span>{[a.subject, a.group_name].filter(Boolean).join(' · ')}</span>
            <em>{es ? `${a.pending_count} por revisar` : `${a.pending_count} to review`}</em>
          </Link></li>)}
        </ul>}
      </div>
      <div className={s.column}>
        <h3><UserRoundX size={18} aria-hidden="true" /> {es ? `Sin actividad esta semana (${inactive.length})` : `No activity this week (${inactive.length})`}</h3>
        {loading ? <p className={s.empty}>{es ? 'Cargando…' : 'Loading…'}</p> : inactive.length === 0 ? <p className={s.empty}>{es ? 'Todos tus estudiantes han estado activos.' : 'All your students have been active.'}</p> : <ul>
          {inactive.slice(0, 5).map((st) => <li key={`${st.group.grade}-${st.group.group_name}-${st.id}`}><Link to={`/docente/alumnos/${encodeURIComponent(st.id)}`}>
            <strong>{st.nombre} {st.apellido}</strong>
            <span>{t(gradeKey(st.group.grade))} · {st.group.group_name}</span>
            <em>{st.seen === null ? (es ? 'Nunca ha usado ArcadIA' : 'Never used ArcadIA') : (es ? `Hace ${Math.floor((now - st.seen) / 86400)} días` : `${Math.floor((now - st.seen) / 86400)} days ago`)}</em>
          </Link></li>)}
        </ul>}
      </div>
    </div>
  </section>;
}
