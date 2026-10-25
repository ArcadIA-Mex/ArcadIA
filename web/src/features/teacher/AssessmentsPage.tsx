import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { teacher } from '@/api';
import { useI18n } from '@/i18n';
import { Badge, Card, EmptyState, QueryState, Stack, buttonClass } from '@/ui';
import { TeacherFrame } from './TeacherFrame';
import styles from './assessments.module.css';

export function AssessmentsPage() {
  const { locale } = useI18n();
  const es = locale === 'es';
  const list = useQuery({ queryKey: ['teacher', 'assignments'], queryFn: () => teacher.assignments() });
  return <TeacherFrame surface title={es ? 'Evaluaciones' : 'Assessments'} subtitle={es ? 'Revisa entregas y publica calificaciones desde cada tarea.' : 'Review submissions and release grades within each assignment.'} className={styles.page}>
    <QueryState query={list}>{rows => rows.length ? <div className={styles.layout}><div className={styles.grid}>{rows.map(a => <Card key={a.id}><Stack gap={3}>
      <h2>{a.title}</h2><p>{a.subject} · {a.group_name}</p>
      <Badge tone={a.pending_count ? 'warning' : 'info'}>{a.pending_count} {es ? 'por revisar' : 'to review'}</Badge>
      <Link className={buttonClass('secondary')} to={`/docente/tareas/${a.id}?from=assessments`}>{es ? 'Revisar tarea' : 'Review assignment'}</Link>
    </Stack></Card>)}</div><aside className={styles.summary}><h2>{es ? 'Resumen de revisión' : 'Review summary'}</h2><strong>{rows.reduce((total, item) => total + item.pending_count, 0)}</strong><p>{es ? 'entregas pendientes' : 'submissions waiting for review'}</p><Link className={buttonClass()} to="/docente/tareas/nueva?from=assessments">{es ? 'Crear tarea' : 'Create assignment'}</Link></aside></div> : <EmptyState title={es ? 'Todavía no hay tareas' : 'No assignments yet'} action={<Link className={buttonClass()} to="/docente/tareas/nueva?from=assessments">{es ? 'Crear tarea' : 'Create assignment'}</Link>} />}</QueryState>
  </TeacherFrame>;
}
