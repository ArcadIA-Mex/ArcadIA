import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Activity, MessagesSquare, Users } from 'lucide-react';
import type { StudentStat } from '@/api';
import { teacher as apiTeacher } from '@/api';
import { teacher, upcomingAssignments } from '@/api/teacher';
import { useAuth } from '@/auth';
import { formatDateTime, formatNumber, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Button, Card, Select, Skeleton, StatCard, StatGrid, Table } from '@/ui';
import { DashboardHeroBackdrop } from '@/ui/DashboardHeroBackdrop';
import flourish from '@/assets/teacher/flourish.svg';
import arrow from '@/assets/teacher/arrow.svg';
import cardChevron from '@/assets/teacher/card-chevron.svg';
import activityChevron from '@/assets/teacher/activity-chevron.svg';
import folder from '@/assets/teacher/folder.svg';
import { TeacherLayout } from './TeacherLayout';
import { AttentionPanel } from './AttentionPanel';
import { nowSeconds } from '@/lib/time';
import { DashboardChatPreview } from '@/ui/DashboardChatPreview';
import { dashboardMessages } from './dashboardMessages';
import s from './dashboard.module.css';

export function TeacherDashboard() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const t = dashboardMessages[locale];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const classes = useQuery({ queryKey: ['teacher', user?.id, 'classes'], queryFn: teacher.classes });
  const assignments = useQuery({ queryKey: ['teacher', user?.id, 'assignments'], queryFn: teacher.assignments });
  const selected = classes.data?.find((item) => item.id === selectedId) ?? classes.data?.[0];
  const stats = useQuery({
    queryKey: ['teacher', user?.id, 'class-stats', selected?.grade, selected?.group_name],
    queryFn: () => apiTeacher.classStats(selected!.grade, selected!.group_name),
    enabled: Boolean(selected),
  });
  const students = useQuery({
    queryKey: ['teacher', user?.id, 'students', selected?.grade, selected?.group_name],
    queryFn: () => apiTeacher.students(selected!.grade, selected!.group_name),
    enabled: Boolean(selected),
  });
  const upcoming = upcomingAssignments(assignments.data ?? []);
  const [now] = useState(nowSeconds);
  const retry = (action: () => void) => <div role="alert" className={s.state}><p>{t.loadError}</p><Button variant="secondary" onClick={action}>{t.retry}</Button></div>;
  return <TeacherLayout>
    <section className={s.hero}>
      <div className={s.greeting}><div className={s.heroText}><h1>{t.greeting} {user?.nombre}!<img className={s.heroAccent} src={flourish} alt="" /></h1><p>{t.summary}</p></div></div>
      <DashboardHeroBackdrop />
    </section>
    <div className={s.content}>
      <div className={s.primary}>
        {classes.isSuccess && assignments.isSuccess && <AttentionPanel classes={classes.data} assignments={assignments.data} now={now} />}
        <DashboardChatPreview audience="teacher" />
        <section aria-labelledby="teacher-classes-title">
          <div className={s.sectionHeading}><h2 id="teacher-classes-title">{t.classes}</h2></div>
          {classes.isPending ? <div role="status" aria-label={t.loading} className={s.classGrid}>{Array.from({length: 6}, (_, i) => <Skeleton key={i} height={205} />)}</div>
            : classes.isError ? retry(() => { void classes.refetch(); })
            : !classes.data.length ? <Card className={s.state}><h2>{t.noClasses}</h2><p>{t.noClassesBody}</p></Card>
            : <div className={s.classGrid}>{classes.data.slice(0, 6).map(cls => {
              const percent = cls.student_count > 0 ? Math.min(100, Math.max(0, (cls.active_week ?? 0) / cls.student_count * 100)) : 0;
              return <Link key={cls.id} to={`/docente/clases/${encodeURIComponent(cls.id)}`} className={s.classCard}>
                <h2>{cls.subject}</h2><p>{t.grade} {cls.grade} · {t.group} {cls.group_name}</p>
                <div className={s.cardBottom}>
                  {cls.active_week !== undefined ? <progress max={100} value={percent} aria-label={`${cls.active_week} ${t.active}`} title={`${cls.active_week} ${t.active}`} /> : <span>{t.noActivity}</span>}
                  <span>{cls.student_count} {cls.student_count === 1 ? t.studentCountOne : t.studentCount}</span><img className={s.cardChevron} src={cardChevron} alt="" />
                </div>
              </Link>;
            })}</div>}
          {!!classes.data?.length && <Link to="/docente/clases" className={s.all}>{t.all}<img src={arrow} alt="" /></Link>}
          {selected && <ClassActivityPanel selected={selected} stats={stats} students={students} locale={locale} t={t} onSelect={setSelectedId} classes={classes.data ?? []} />}
        </section>
      </div>
      <aside className={s.side}>
        <Card className={s.activities}>
          <div className={s.sectionHeading}><h2>{t.upcoming}</h2><Link to="/docente/tareas">{t.all}<img src={arrow} alt="" /></Link></div>
          {assignments.isPending ? <div role="status" aria-label={t.loading}><Skeleton height={74} /></div>
            : assignments.isError ? retry(() => { void assignments.refetch(); })
            : upcoming.length === 0 ? <p className={s.empty}>{t.noActivities}</p>
            : <ul className={s.activityList}>{upcoming.map(item => <li key={item.id}><Link to={`/docente/tareas/${encodeURIComponent(item.id)}`}>
              <span className={s.folder}><img src={folder} alt="" /></span><span className={s.activityCopy}><strong>{item.title}</strong><span>{item.subject} · {new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', { month: 'short', day: 'numeric' }).format(item.due_at! * 1000)}</span></span>
              <img src={activityChevron} className={s.activityChevron} alt="" />
            </Link></li>)}</ul>}
        </Card>
      </aside>
    </div>
  </TeacherLayout>;
}

function ClassActivityPanel({
  selected,
  stats,
  students,
  locale,
  t,
  onSelect,
  classes,
}: {
  selected: { id: string; grade: number; group_name: string; subject: string };
  stats: ReturnType<typeof apiTeacher.classStats> extends Promise<infer T> ? { data?: T; isPending: boolean; isError: boolean; refetch: () => unknown } : never;
  students: ReturnType<typeof apiTeacher.students> extends Promise<infer T> ? { data?: T; isPending: boolean; isError: boolean; refetch: () => unknown } : never;
  locale: 'es' | 'en';
  t: typeof dashboardMessages.es;
  onSelect: (id: string) => void;
  classes: Array<{ id: string; grade: number; group_name: string; subject: string }>;
}) {
  const columns: Column<StudentStat>[] = [
    { key: 'name', header: t.student, render: (student) => <Link to={`/docente/alumnos/${student.id}`}>{student.nombre} {student.apellido}</Link> },
    { key: 'prompts', header: t.prompts, numeric: true, render: (student) => formatNumber(student.prompts_today, locale) },
    { key: 'last', header: t.lastActivity, render: (student) => student.last_activity ? formatDateTime(student.last_activity, locale) : <span className={s.muted}>{t.never}</span> },
  ];
  return <Card className={s.activityPanel}>
    <div className={s.activityHeader}>
      <div><h2>{t.activityTitle}</h2><p>{selected.subject} · {t.grade} {selected.grade} · {t.group} {selected.group_name}</p></div>
      <Select label={t.selectClass} hideLabel options={classes.map((item) => ({ value: item.id, label: `${item.subject} · ${t.grade} ${item.grade} · ${t.group} ${item.group_name}` }))} value={selected.id} onChange={(event) => onSelect(event.target.value)} />
    </div>
    {stats.isPending ? <Skeleton height={110} /> : stats.isError ? <div role="alert" className={s.state}><p>{t.loadError}</p><Button variant="secondary" size="sm" onClick={() => { void stats.refetch(); }}>{t.retry}</Button></div> : <StatGrid>
      <StatCard tint="sage" icon={<Users size={20} />} value={formatNumber(stats.data?.totalStudents ?? 0, locale)} label={t.totalStudents} />
      <StatCard tint="mint" icon={<Activity size={20} />} value={formatNumber(stats.data?.activeToday ?? 0, locale)} label={t.activeToday} />
      <StatCard tint="lavender" icon={<MessagesSquare size={20} />} value={formatNumber(stats.data?.promptsToday ?? 0, locale)} label={t.promptsToday} />
    </StatGrid>}
    {students.isPending ? <Skeleton height={190} /> : students.isError ? <div role="alert" className={s.state}><p>{t.loadError}</p><Button variant="secondary" size="sm" onClick={() => { void students.refetch(); }}>{t.retry}</Button></div> : <Table caption={t.activityTitle} columns={columns} rows={students.data ?? []} rowKey={(student) => student.id} emptyText={t.studentsEmpty} />}
  </Card>;
}
