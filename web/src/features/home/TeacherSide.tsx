import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NotebookPen } from 'lucide-react';
import { teacher } from '@/api';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import { Button, ErrorState, SideCard, SideList, SideRow, Skeleton } from '@/ui';
import styles from './Home.module.css';

/** "Próximas actividades": the teacher's assignments with the nearest due dates first. */
export function UpcomingCard({ limit = 3 }: { limit?: number }) {
  const { t, locale } = useI18n();
  const list = useQuery({ queryKey: ['teacher', 'assignments'], queryFn: () => teacher.assignments() });
  const [now] = useState(() => Date.now() / 1000);
  const rows = [...(list.data ?? [])].sort((a, b) => {
    const da = a.due_at ?? Number.MAX_SAFE_INTEGER;
    const db = b.due_at ?? Number.MAX_SAFE_INTEGER;
    const fa = da >= now ? 0 : 1;
    const fb = db >= now ? 0 : 1;
    return fa - fb || da - db || b.created_at - a.created_at;
  });

  return (
    <SideCard title={t('screens.teacher.upcoming')} action={{ to: '/docente/tareas', label: t('screens.viewAll') }}>
      {list.isPending ? (
        <Skeleton height={160} />
      ) : list.isError ? (
        <ErrorState
          title={t('home.loadError')}
          action={
            <Button variant="secondary" size="sm" onClick={() => list.refetch()}>
              {t('ui.retry')}
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        <p className={styles.muted}>{t('screens.teacher.upcomingEmpty')}</p>
      ) : (
        <SideList>
          {rows.slice(0, limit).map((a) => (
            <li key={a.id}>
              <SideRow
                to={`/docente/tareas/${a.id}`}
                icon={<NotebookPen size={20} />}
                title={a.title}
                meta={[
                  `${t(gradeKey(a.grade))} ${a.group_name}`,
                  a.due_at ? formatDate(a.due_at, locale, { day: 'numeric', month: 'short' }) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            </li>
          ))}
        </SideList>
      )}
    </SideCard>
  );
}
