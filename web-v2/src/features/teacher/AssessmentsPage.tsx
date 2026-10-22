import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { teacher } from '@/api';
import { useI18n } from '@/i18n';
import { Badge, Card, EmptyState, PageHeader, QueryState, Stack, buttonClass } from '@/ui';

export function AssessmentsPage() {
  const { locale } = useI18n();
  const es = locale === 'es';
  const list = useQuery({ queryKey: ['teacher', 'assignments'], queryFn: () => teacher.assignments() });
  return <Stack>
    <PageHeader title={es ? 'Evaluaciones' : 'Assessments'} subtitle={es ? 'Revisa entregas y publica calificaciones desde cada tarea.' : 'Review submissions and release grades within each assignment.'} />
    <QueryState query={list}>{rows => rows.length ? rows.map(a => <Card key={a.id}><Stack gap={3}>
      <h2>{a.title}</h2><p>{a.subject} · {a.group_name}</p>
      <Badge tone={a.pending_count ? 'warning' : 'info'}>{a.pending_count} {es ? 'por revisar' : 'to review'}</Badge>
      <Link className={buttonClass('secondary')} to={`/docente/tareas/${a.id}`}>{es ? 'Revisar tarea' : 'Review assignment'}</Link>
    </Stack></Card>) : <EmptyState title={es ? 'Todavía no hay tareas' : 'No assignments yet'} action={<Link className={buttonClass()} to="/docente/tareas/nueva">{es ? 'Crear tarea' : 'Create assignment'}</Link>} />}</QueryState>
  </Stack>;
}
