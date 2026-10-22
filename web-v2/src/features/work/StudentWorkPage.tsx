import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { student } from '@/api';
import { formatDate, useI18n } from '@/i18n';
import { Badge, Card, EmptyState, PageHeader, QueryState, Stack, buttonClass } from '@/ui';
export function StudentWorkPage() {
  const { locale, t } = useI18n();
  const work = useQuery({ queryKey: ['student', 'work'], queryFn: () => student.work() });
  return <Stack><PageHeader title={locale === 'es' ? 'Mis tareas' : 'My assignments'} />
    <QueryState query={work}>{data => data.assignments.length ? data.assignments.map(a => <Card key={a.id}><Stack gap={3}>
      <h2>{a.title}</h2><p>{a.subject} · {a.teacher_nombre} {a.teacher_apellido}</p>
      {a.due_at && <p>{t('work.due', { date: formatDate(a.due_at, locale) })}</p>}
      <Badge>{a.score !== null ? t('work.score', { score: a.score, max: a.max_score ?? 100 }) : a.submission_id ? t('work.pendingReview') : (locale === 'es' ? 'Por entregar' : 'Not submitted')}</Badge>
      <Link className={buttonClass('secondary')} to={`/estudiante/trabajo/tarea/${a.id}`}>{locale === 'es' ? 'Abrir tarea' : 'Open assignment'}</Link>
    </Stack></Card>) : <EmptyState title={locale === 'es' ? 'Todavía no hay tareas' : 'No assignments yet'} />}</QueryState>
  </Stack>;
}
