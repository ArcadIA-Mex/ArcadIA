import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, ClipboardList } from 'lucide-react';
import { student } from '@/api';
import { formatDate, useI18n } from '@/i18n';
import { todayPlan } from './today';
import c from './todayCard.module.css';

/** "Para hoy": the student's classes today and the tasks due today or already late. */
export function TodayCard() {
  const { locale } = useI18n();
  const es = locale === 'es';
  const [now] = useState(() => new Date());
  const schedule = useQuery({ queryKey: ['student', 'schedule'], queryFn: () => student.schedule() });
  const work = useQuery({ queryKey: ['student', 'work'], queryFn: () => student.work() });
  const plan = useMemo(() => todayPlan(Array.isArray(schedule.data) ? schedule.data : [], work.data, now), [schedule.data, work.data, now]);
  if (!schedule.isSuccess || !work.isSuccess) return null;
  const day = formatDate(now, locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const nothing = plan.classes.length === 0 && plan.tasks.length === 0;

  return <section className={c.card} aria-labelledby="today-title">
    <div className={c.head}>
      <h2 id="today-title">{es ? 'Para hoy' : 'For today'}</h2>
      <span className={c.day}>{day}</span>
    </div>
    {nothing ? <p className={c.empty}>
      {es ? 'Hoy no tienes clases ni entregas. ' : 'No classes or work due today. '}
      <Link to="/estudiante/agentes">{es ? 'Buen momento para repasar con el asistente.' : 'A good time to review with the assistant.'}</Link>
    </p> : <div className={c.columns}>
      <div>
        <h3><CalendarClock size={18} aria-hidden="true" /> {es ? 'Tus clases' : 'Your classes'}</h3>
        {plan.classes.length === 0 ? <p className={c.empty}>{es ? 'Hoy no tienes clases.' : 'No classes today.'}</p> : <ul>
          {plan.classes.map((cls) => <li key={cls.id}><Link to={`/estudiante/materias/${encodeURIComponent(cls.subject)}`}>
            <span className={c.time}>{cls.start_time}{cls.end_time ? `–${cls.end_time}` : ''}</span>
            <span className={c.copy}><strong>{cls.subject}</strong>{cls.teacher_nombre && <span>{cls.teacher_nombre} {cls.teacher_apellido}</span>}</span>
          </Link></li>)}
        </ul>}
      </div>
      <div>
        <h3><ClipboardList size={18} aria-hidden="true" /> {es ? 'Entregas' : 'Due'}</h3>
        {plan.tasks.length === 0 ? <p className={c.empty}>{es ? 'Nada que entregar hoy.' : 'Nothing due today.'}</p> : <ul>
          {plan.tasks.map((task) => <li key={task.id}><Link to={`/estudiante/trabajo/tarea/${encodeURIComponent(task.id)}`}>
            <span className={c.copy}><strong>{task.title}</strong><span>{task.subject}</span></span>
            <span className={task.overdue ? c.late : c.due}>{task.overdue
              ? (es ? `Atrasada · ${formatDate(task.due_at, locale, { day: 'numeric', month: 'short' })}` : `Late · ${formatDate(task.due_at, locale, { day: 'numeric', month: 'short' })}`)
              : (es ? `Hoy ${formatDate(task.due_at, locale, { hour: '2-digit', minute: '2-digit' })}` : `Today ${formatDate(task.due_at, locale, { hour: '2-digit', minute: '2-digit' })}`)}</span>
          </Link></li>)}
        </ul>}
      </div>
    </div>}
  </section>;
}
