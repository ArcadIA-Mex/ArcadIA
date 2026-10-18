import { Link } from 'react-router';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, MessagesSquare, Plus, Users } from 'lucide-react';
import type { StudentStat } from '@/api';
import { teacher } from '@/api';
import { useAuth } from '@/auth';
import type { Column } from '@/ui';
import { formatDateTime, formatNumber, gradeKey, useI18n } from '@/i18n';
import {
  Button,
  buttonClass,
  ClassroomArt,
  EmptyState,
  ErrorState,
  HeroBand,
  PageColumns,
  SectionHead,
  Select,
  Skeleton,
  StatCard,
  StatGrid,
  SUBJECT_TINTS,
  SubjectCard,
  Table,
} from '@/ui';
import { UpcomingCard } from './TeacherSide';
import styles from './Home.module.css';

/** Figma teacher home (358:1285). */
export function TeacherHome() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const list = classes.data ?? [];
  const selected = list.find((c) => c.id === selectedId) ?? list[0];

  const stats = useQuery({
    queryKey: ['teacher', 'class-stats', selected?.grade, selected?.group_name],
    queryFn: () => teacher.classStats(selected!.grade, selected!.group_name),
    enabled: !!selected,
  });
  const students = useQuery({
    queryKey: ['teacher', 'students', selected?.grade, selected?.group_name],
    queryFn: () => teacher.students(selected!.grade, selected!.group_name),
    enabled: !!selected,
  });

  const hero = (
    <HeroBand
      sparkle
      title={t('screens.greeting', { name: user?.nombre ?? '' })}
      subtitle={t('screens.teacher.subtitle')}
      art={<ClassroomArt />}
      overlap={150}
    >
      <div className={styles.heroActions}>
        <Link to="/docente/actividades/nueva" className={buttonClass('primary')}>
          <Plus size={18} aria-hidden />
          {t('screens.teacher.newActivity')}
        </Link>
        <Link to="/docente/tareas/nueva" className={buttonClass('secondary')}>
          {t('assign.new')}
        </Link>
      </div>
    </HeroBand>
  );

  const retry = (q: { refetch: () => unknown }) => (
    <Button variant="secondary" size="sm" onClick={() => q.refetch()}>
      {t('ui.retry')}
    </Button>
  );

  let main;
  if (classes.isPending) {
    main = <Skeleton height={220} />;
  } else if (classes.isError) {
    main = <ErrorState title={t('home.loadError')} action={retry(classes)} />;
  } else if (!selected) {
    main = <EmptyState title={t('home.teacher.noClasses')} text={t('home.teacher.noClassesText')} />;
  } else {
    const columns: Column<StudentStat>[] = [
      { key: 'name', header: t('home.teacher.student'), render: (s) => <Link to={`/docente/alumnos/${s.id}`}>{`${s.nombre} ${s.apellido}`}</Link> },
      { key: 'prompts', header: t('home.teacher.prompts'), numeric: true, render: (s) => formatNumber(s.prompts_today, locale) },
      {
        key: 'last',
        header: t('home.teacher.lastActivity'),
        render: (s) => (s.last_activity ? formatDateTime(s.last_activity, locale) : <span className={styles.muted}>{t('home.teacher.never')}</span>),
      },
    ];
    main = (
      <>
        <div className={styles.cardGrid}>
          {list.slice(0, 6).map((c, i) => (
            <SubjectCard
              key={c.id}
              to={`/docente/clases/${c.id}`}
              title={c.subject}
              tint={SUBJECT_TINTS[i % SUBJECT_TINTS.length]!}
              progress={c.active_week !== undefined && c.student_count > 0 ? c.active_week / c.student_count : undefined}
              meta={`${t(gradeKey(c.grade))} ${c.group_name} · ${t('screens.teacher.students', { n: formatNumber(c.student_count, locale) })}`}
            />
          ))}
        </div>
        <div className={styles.viewAllRow}>
          <SectionHead title="" action={{ to: '/docente/clases', label: t('screens.viewAll') }} />
        </div>

        <section className={styles.section} aria-labelledby="teacher-students">
          <h2 id="teacher-students" className={styles.sectionTitle}>
            {t('screens.teacher.activityTitle')}
          </h2>
          <div className={styles.classPicker}>
            <Select
              label={t('home.teacher.classLabel')}
              value={selected.id}
              onChange={(e) => setSelectedId(e.target.value)}
              options={list.map((c) => ({
                value: c.id,
                label: t('home.teacher.classOption', { grade: t(gradeKey(c.grade)), group: c.group_name, subject: c.subject }),
              }))}
            />
          </div>
          {stats.isPending ? (
            <Skeleton height={140} />
          ) : stats.isError ? (
            <ErrorState title={t('home.loadError')} action={retry(stats)} />
          ) : (
            <StatGrid>
              <StatCard tint="sage" icon={<Users size={20} />} value={formatNumber(stats.data.totalStudents, locale)} label={t('home.teacher.totalStudents')} />
              <StatCard tint="mint" icon={<Activity size={20} />} value={formatNumber(stats.data.activeToday, locale)} label={t('home.teacher.activeToday')} />
              <StatCard tint="lavender" icon={<MessagesSquare size={20} />} value={formatNumber(stats.data.promptsToday, locale)} label={t('home.teacher.promptsToday')} />
            </StatGrid>
          )}
          {students.isPending ? (
            <Skeleton height={200} />
          ) : students.isError ? (
            <ErrorState title={t('home.loadError')} action={retry(students)} />
          ) : (
            <Table caption={t('home.teacher.studentsCaption')} columns={columns} rows={students.data} rowKey={(s) => s.id} emptyText={t('home.teacher.studentsEmpty')} />
          )}
        </section>
      </>
    );
  }

  return (
    <>
      {hero}
      <PageColumns main={main} side={<UpcomingCard />} />
    </>
  );
}
