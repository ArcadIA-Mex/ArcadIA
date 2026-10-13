import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { student } from '@/api';
import { useAuth } from '@/auth';
import { PromptFeed } from '@/features/classes/PromptFeed';
import { gradeKey, useI18n } from '@/i18n';
import { buttonClass, Card, CardHeader, EmptyState, PageHeader, QueryState, Stack } from '@/ui';
import { WeeklySchedule } from './WeeklySchedule';

export function StudentProfilePage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const schedule = useQuery({ queryKey: ['student', 'schedule'], queryFn: () => student.schedule() });
  const history = useQuery({ queryKey: ['student', 'history'], queryFn: () => student.history() });

  return (
    <Stack>
      <PageHeader
        overline={user?.schoolName}
        title={user ? `${user.nombre} ${user.apellido}` : t('profile.title')}
        subtitle={user?.grade ? `${t(gradeKey(user.grade))} · ${user.groupName ?? ''}` : undefined}
        actions={
          <Link to="/estudiante/cuenta" className={buttonClass('secondary')}>
            {t('profile.account')}
          </Link>
        }
      />
      <Card>
        <CardHeader title={t('profile.schedule')} />
        <QueryState query={schedule}>
          {(rows) => (
            <WeeklySchedule
              classes={rows}
              caption={t('profile.scheduleCaption')}
              empty={t('profile.noSchedule')}
              detail={(c) => {
                const row = rows.find((r) => r.id === c.id);
                return row?.teacher_nombre ? t('profile.teacher', { name: `${row.teacher_nombre} ${row.teacher_apellido ?? ''}` }) : null;
              }}
            />
          )}
        </QueryState>
      </Card>
      <Card>
        <CardHeader title={t('profile.history')} />
        <QueryState query={history}>
          {(rows) => (rows.length === 0 ? <EmptyState title={t('profile.historyEmpty')} /> : <PromptFeed label={t('profile.history')} prompts={rows} showAnswer />)}
        </QueryState>
      </Card>
    </Stack>
  );
}
