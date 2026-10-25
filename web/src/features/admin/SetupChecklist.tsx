import { Link } from 'react-router';
import { useQueries } from '@tanstack/react-query';
import { CheckCircle2, ChevronRight, Circle } from 'lucide-react';
import { admin } from '@/api';
import { useI18n } from '@/i18n';
import { setupSteps } from './setup';
import c from './setupChecklist.module.css';

/** "Configura tu escuela": what an admin still has to do before the school uses ArcadIA day to day. */
export function SetupChecklist({ activeUsers }: { activeUsers: number }) {
  const { locale } = useI18n();
  const es = locale === 'es';
  const [users, classes, codes, limits] = useQueries({
    queries: [
      { queryKey: ['admin', 'users'], queryFn: () => admin.users() },
      { queryKey: ['admin', 'classes'], queryFn: () => admin.classes() },
      { queryKey: ['admin', 'invite-codes'], queryFn: () => admin.inviteCodes() },
      { queryKey: ['admin', 'limits'], queryFn: () => admin.limits() },
    ],
  });
  // The checklist is a helper, so a failed request hides it instead of blocking the dashboard.
  if (!users.isSuccess || !classes.isSuccess || !codes.isSuccess || !limits.isSuccess) return null;
  const steps = setupSteps({ users: users.data, classes: classes.data, codes: codes.data, limits: limits.data, activeUsers });
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);

  const list = <ol className={c.steps}>
    {steps.map((step) => {
      const copy = es ? step.es : step.en;
      return <li key={step.key} data-done={step.done || undefined} data-next={step === next || undefined}>
        <Link to={step.to}>
          {step.done ? <CheckCircle2 className={c.icon} size={20} aria-hidden /> : <Circle className={c.icon} size={20} aria-hidden />}
          <span className={c.copy}><strong>{copy.title}</strong><span>{copy.detail}</span></span>
          <span className="sr-only">{step.done ? (es ? 'Listo' : 'Done') : (es ? 'Pendiente' : 'To do')}</span>
          <ChevronRight className={c.chevron} size={16} aria-hidden />
        </Link>
      </li>;
    })}
  </ol>;

  if (!next) return <section className={c.card} aria-labelledby="setup-title">
    <details className={c.ready}>
      <summary>
        <CheckCircle2 size={22} aria-hidden />
        <h2 id="setup-title">{es ? 'Tu escuela está lista' : 'Your school is set up'}</h2>
        <span className={c.readyNote}>{es ? 'Docentes, clases, horarios, estudiantes y límites configurados. Toca para ver los pasos.' : 'Teachers, classes, times, students and limits are all in place. Tap to see the steps.'}</span>
      </summary>
      {list}
    </details>
  </section>;

  return <section className={c.card} aria-labelledby="setup-title">
    <div className={c.head}>
      <div>
        <h2 id="setup-title">{es ? 'Configura tu escuela' : 'Set up your school'}</h2>
        <p>{es ? `${done} de ${steps.length} pasos listos` : `${done} of ${steps.length} steps done`}</p>
      </div>
      <Link className={c.next} to={next.to}>{es ? 'Siguiente paso' : 'Next step'}<ChevronRight size={16} aria-hidden /></Link>
    </div>
    <div className={c.progress} role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label={es ? 'Avance de configuración' : 'Setup progress'}>
      <span style={{ width: `${(done / steps.length) * 100}%` }} />
    </div>
    {list}
  </section>;
}
