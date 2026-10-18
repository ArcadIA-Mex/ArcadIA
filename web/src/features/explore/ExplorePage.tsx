import { useQuery } from '@tanstack/react-query';
import { student } from '@/api';
import { useAuth } from '@/auth';
import { NextTasksCard, ExplorePromo } from '@/features/home/StudentSide';
import { gradeKey, useI18n } from '@/i18n';
import { EmptyState, HeroBand, PageColumns, QueryState, SUBJECT_TINTS, SubjectCard } from '@/ui';
import { groupBySubject, subjectPath } from './subjects';
import styles from './explore.module.css';

/** "Mis materias": every subject (campo formativo) with books for the student's grade. */
export function ExplorePage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const books = useQuery({ queryKey: ['student', 'books'], queryFn: () => student.books() });
  return (
    <>
      <HeroBand
        sparkle
        title={t('screens.student.subjects')}
        subtitle={user?.grade ? t(gradeKey(user.grade)) : t('screens.subjects.subtitle')}
        overlap={90}
      />
      <PageColumns
        main={
          <QueryState query={books}>
            {(rows) =>
              rows.length === 0 ? (
                <EmptyState title={t('explore.empty')} />
              ) : (
                <div className={styles.grid}>
                  {groupBySubject(rows).map((s, i) => (
                    <SubjectCard
                      key={s.subject}
                      to={subjectPath(s.subject)}
                      title={s.subject}
                      tint={SUBJECT_TINTS[i % SUBJECT_TINTS.length]!}
                      meta={t('screens.student.subjectMeta', { units: s.units })}
                    />
                  ))}
                </div>
              )
            }
          </QueryState>
        }
        side={
          <>
            <NextTasksCard limit={3} />
            <ExplorePromo />
          </>
        }
      />
    </>
  );
}
