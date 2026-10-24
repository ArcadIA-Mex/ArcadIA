import { useQuery } from '@tanstack/react-query';
import { Flame } from 'lucide-react';
import { student } from '@/api';
import { useAuth } from '@/auth';
import { formatNumber, useI18n } from '@/i18n';
import { Button, cx, ErrorState, HeroCard, MascotArt, PageColumns, SectionHead, Skeleton, SUBJECT_TINTS, SubjectCard } from '@/ui';
import { groupBySubject, subjectPath } from '@/features/explore/subjects';
import { ExplorePromo, NextTasksCard } from './StudentSide';
import styles from './Home.module.css';

/** Figma student home (398:1764). */
export function StudentHome() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const stats = useQuery({ queryKey: ['student', 'stats'], queryFn: () => student.stats() });
  const books = useQuery({ queryKey: ['student', 'books'], queryFn: () => student.books() });
  const streak = stats.data?.streak ?? 0;

  const main = (
    <>
      <HeroCard title={t('screens.greeting', { name: user?.nombre ?? '' })} subtitle={t('screens.student.subtitle')} art={<MascotArt />} />
      <section className={styles.section} aria-labelledby="student-subjects">
        <SectionHead id="student-subjects" title={t('screens.student.subjects')} action={{ to: '/estudiante/explorar', label: t('screens.viewAll') }} />
        {books.isPending ? (
          <Skeleton height={200} />
        ) : books.isError ? (
          <ErrorState
            title={t('home.loadError')}
            action={
              <Button variant="secondary" size="sm" onClick={() => books.refetch()}>
                {t('ui.retry')}
              </Button>
            }
          />
        ) : books.data.length === 0 ? (
          <p className={styles.muted}>{t('screens.student.subjectsEmpty')}</p>
        ) : (
          <div className={styles.cardGrid}>
            {groupBySubject(books.data).map((s, i) => (
              <SubjectCard
                key={s.subject}
                to={subjectPath(s.subject)}
                title={s.subject}
                tint={SUBJECT_TINTS[i % SUBJECT_TINTS.length]!}
                meta={t('screens.student.subjectMeta', { units: s.units })}
              />
            ))}
          </div>
        )}
      </section>
    </>
  );

  const side = (
    <>
      <section className={styles.streak} aria-labelledby="student-streak">
        <span className={styles.streakIcon} aria-hidden>
          <Flame size={32} />
        </span>
        <div className={styles.streakText}>
          <h2 id="student-streak" className={styles.streakTitle}>
            {t('screens.student.streak')}
          </h2>
          {stats.isPending ? (
            <Skeleton height={20} width={120} />
          ) : (
            <div className={styles.streakRow}>
              <strong>{t('screens.student.streakDays', { n: formatNumber(streak, locale) })}</strong>
              <span className={styles.dots} aria-hidden>
                {[0, 1, 2, 3, 4].map((i) => (
                  <span key={i} className={cx(styles.dot, i < streak && styles.dotOn)} />
                ))}
              </span>
            </div>
          )}
        </div>
      </section>
      <NextTasksCard />
      <ExplorePromo />
    </>
  );

  return <PageColumns main={main} side={side} />;
}
