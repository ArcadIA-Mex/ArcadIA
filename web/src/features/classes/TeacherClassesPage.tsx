import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { teacher } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import { Card, CardHeader, EmptyState, Muted, QueryState } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { ClassActivityPanel } from '@/features/teacher/ClassActivityPanel';
import { WeeklySchedule } from '../profile/WeeklySchedule';
import styles from './classes.module.css';

export function TeacherClassesPage() {
  const { t } = useI18n();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const scheduleLabel = (c: {day_of_week: number | null; start_time: string | null; end_time: string | null}) =>
    c.day_of_week !== null && c.start_time && c.end_time
      ? t('classesAdmin.schedule', {day:t(`days.${c.day_of_week}` as 'days.1'),start:c.start_time,end:c.end_time})
      : t('classesAdmin.noSchedule');

  return (
    <TeacherFrame surface title={t('tclass.title')} subtitle={t('tclass.subtitle')} className={styles.page}>
      <QueryState query={classes}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title={t('tclass.empty')} text={t('tclass.emptyText')} />
          ) : (
            <>
              <ClassActivityPanel classes={rows} className={styles.activityPanel} />
              <div className={styles.classLayout}>
                <div className={styles.cards}>
                  {rows.map((c) => (
                    <Link key={c.id} to={`/docente/clases/${c.id}`} className={styles.classCard}>
                      <span className={styles.classTitle}>
                        {t(gradeKey(c.grade))} · {c.group_name}
                      </span>
                      <span>{c.subject}</span>
                      <Muted>{c.student_count === 1 ? t('tclass.cardOne') : t('tclass.card', { students: c.student_count })}</Muted>
                      <Muted>{scheduleLabel({ day_of_week: c.day_of_week ?? null, start_time: c.start_time ?? null, end_time: c.end_time ?? null })}</Muted>
                    </Link>
                  ))}
                </div>
                <aside className={styles.scheduleIsland}>
                  <Card className={styles.schedule}>
                    <CardHeader title={t('profile.schedule')} />
                    <WeeklySchedule classes={rows} caption={t('profile.scheduleCaption')} empty={t('profile.noSchedule')} preview="three-day" />
                  </Card>
                </aside>
              </div>
            </>
          )
        }
      </QueryState>
    </TeacherFrame>
  );
}
