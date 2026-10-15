import { Link } from 'react-router';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, MessagesSquare, Users } from 'lucide-react';
import type { StudentStat } from '@/api';
import { teacher } from '@/api';
import { useAuth } from '@/auth';
import type { Column } from '@/ui';
import { formatDateTime, formatNumber, useI18n } from '@/i18n';
import { Button, buttonClass, Row, EmptyState, ErrorState, PageHeader, Select, Skeleton, StatCard, StatGrid, Table } from '@/ui';
import styles from './Home.module.css';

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

  const header = <PageHeader overline={t('home.teacher.overline')} title={t('home.greeting', { name: user?.nombre ?? '' })} />;

  if (classes.isPending) {
    return (
      <div className={styles.stack}>
        {header}
        <Skeleton height={48} width={320} />
        <Skeleton height={140} />
      </div>
    );
  }
  if (classes.isError) {
    return (
      <div className={styles.stack}>
        {header}
        <ErrorState title={t('home.loadError')} action={<Button variant="secondary" size="sm" onClick={() => classes.refetch()}>{t('ui.retry')}</Button>} />
      </div>
    );
  }
  if (!selected) {
    return (
      <div className={styles.stack}>
        {header}
        <EmptyState title={t('home.teacher.noClasses')} text={t('home.teacher.noClassesText')} />
      </div>
    );
  }

  const gradeName = (grade: number) => t(`gradeNames.${grade}` as 'gradeNames.6');
  const columns: Column<StudentStat>[] = [
    { key: 'name', header: t('home.teacher.student'), render: (s) => <Link to={`/docente/alumnos/${s.id}`}>{`${s.nombre} ${s.apellido}`}</Link> },
    { key: 'prompts', header: t('home.teacher.prompts'), numeric: true, render: (s) => formatNumber(s.prompts_today, locale) },
    {
      key: 'last',
      header: t('home.teacher.lastActivity'),
      render: (s) => (s.last_activity ? formatDateTime(s.last_activity, locale) : <span className={styles.muted}>{t('home.teacher.never')}</span>),
    },
  ];

  return (
    <div className={styles.stack}>
      {header}
      <Row gap={3} wrap>
        <Link to="/docente/tareas/nueva" className={buttonClass('primary')}>{t('assign.new')}</Link>
        <Link to="/docente/tareas" className={buttonClass('secondary')}>{t('navigation.manageAssignments')}</Link>
        <Link to="/docente/clases" className={buttonClass('ghost')}>{t('navigation.manageClasses')}</Link>
      </Row>
      <div className={styles.classPicker}>
        <Select
          label={t('home.teacher.classLabel')}
          value={selected.id}
          onChange={(e) => setSelectedId(e.target.value)}
          options={list.map((c) => ({
            value: c.id,
            label: t('home.teacher.classOption', { grade: gradeName(c.grade), group: c.group_name, subject: c.subject }),
          }))}
        />
      </div>

      {stats.isPending ? (
        <Skeleton height={140} />
      ) : stats.isError ? (
        <ErrorState title={t('home.loadError')} action={<Button variant="secondary" size="sm" onClick={() => stats.refetch()}>{t('ui.retry')}</Button>} />
      ) : (
        <StatGrid>
          <StatCard tint="sage" icon={<Users size={20} />} value={formatNumber(stats.data.totalStudents, locale)} label={t('home.teacher.totalStudents')} />
          <StatCard tint="mint" icon={<Activity size={20} />} value={formatNumber(stats.data.activeToday, locale)} label={t('home.teacher.activeToday')} />
          <StatCard tint="lavender" icon={<MessagesSquare size={20} />} value={formatNumber(stats.data.promptsToday, locale)} label={t('home.teacher.promptsToday')} />
        </StatGrid>
      )}

      <section className={styles.stack} aria-labelledby="teacher-students">
        <h2 id="teacher-students">{t('home.teacher.studentsTitle')}</h2>
        {students.isPending ? (
          <Skeleton height={200} />
        ) : students.isError ? (
          <ErrorState title={t('home.loadError')} action={<Button variant="secondary" size="sm" onClick={() => students.refetch()}>{t('ui.retry')}</Button>} />
        ) : (
          <Table
            caption={t('home.teacher.studentsCaption')}
            columns={columns}
            rows={students.data}
            rowKey={(s) => s.id}
            emptyText={t('home.teacher.studentsEmpty')}
          />
        )}
      </section>
    </div>
  );
}
