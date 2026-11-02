import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { ClassActivity, ClassStats, StudentStat } from '@/api';
import { teacher as apiTeacher } from '@/api';
import { teacher, upcomingAssignments } from '@/api/teacher';
import { useAuth } from '@/auth';
import { formatDateTime, formatNumber, useI18n } from '@/i18n';
import { Button, Card, Select, Skeleton } from '@/ui';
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
  const activity = useQuery({
    queryKey: ['teacher', user?.id, 'class-activity', selected?.grade, selected?.group_name],
    queryFn: () => apiTeacher.classActivity(selected!.grade, selected!.group_name),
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
          {selected && <ClassActivityPanel selected={selected} stats={stats} students={students} activity={activity} locale={locale} t={t} onSelect={setSelectedId} classes={classes.data ?? []} />}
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

type QueryLike<T> = { data?: T; isPending: boolean; isError: boolean; refetch: () => unknown };

function FolderIcon() {
  return <svg width="24" height="18" viewBox="0 0 27.83 20.08" fill="none" aria-hidden="true" focusable="false">
    <path d="M1 19.08V1h9.04l2.59 2.58h14.2v15.5H1Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M6.17 10.04h15.5M6.17 13.92H16.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

function ClassActivityPanel({
  selected,
  stats,
  students,
  activity,
  locale,
  t,
  onSelect,
  classes,
}: {
  selected: { id: string; grade: number; group_name: string; subject: string };
  stats: QueryLike<ClassStats>;
  students: QueryLike<StudentStat[]>;
  activity: QueryLike<ClassActivity>;
  locale: 'es' | 'en';
  t: typeof dashboardMessages.es;
  onSelect: (id: string) => void;
  classes: Array<{ id: string; grade: number; group_name: string; subject: string }>;
}) {
  const errorState = (refetch: () => unknown) => <div role="alert" className={s.state}><p>{t.loadError}</p><Button variant="secondary" size="sm" onClick={() => { void refetch(); }}>{t.retry}</Button></div>;
  const ranked = [...(students.data ?? [])].sort((a, b) => b.prompts_today - a.prompts_today).slice(0, 5);
  const maxPrompts = Math.max(1, ...ranked.map((student) => student.prompts_today));
  const topics = (activity.data?.topSubjects ?? []).filter((item) => item.subject).slice(0, 3);
  const statItems = [
    { value: stats.data?.totalStudents ?? 0, label: t.totalStudents },
    { value: stats.data?.activeToday ?? 0, label: t.activeToday },
    { value: stats.data?.promptsToday ?? 0, label: t.promptsToday },
  ];
  return <Card className={s.activityPanel}>
    <div className={s.activityHeader}>
      <h2 id="class-activity-title">{t.activityTitle}</h2>
      <Select className={s.activitySelect} label={t.selectClass} hideLabel options={classes.map((item) => ({ value: item.id, label: `${item.subject} · ${t.grade} ${item.grade} · ${t.group} ${item.group_name}` }))} value={selected.id} onChange={(event) => onSelect(event.target.value)} />
      <Link to={`/docente/clases/${encodeURIComponent(selected.id)}`} className={s.activityAll}>{t.all}<img src={arrow} alt="" /></Link>
    </div>
    {stats.isPending ? <Skeleton height={124} /> : stats.isError ? errorState(stats.refetch) : <ul className={s.statRow} aria-label={t.activityTitle}>
      {statItems.map((item) => <li key={item.label} className={s.statTile}>
        <span className={s.statIcon}><FolderIcon /></span>
        <span className={s.statCopy}><strong>{formatNumber(item.value, locale)}</strong><span>{item.label}</span></span>
      </li>)}
    </ul>}
    <div className={s.activityDetail}>
      <section className={s.detailCard} aria-labelledby="class-activity-students">
        <h3 id="class-activity-students">{t.byStudent}</h3>
        {students.isPending ? <Skeleton height={190} /> : students.isError ? errorState(students.refetch)
          : ranked.length === 0 ? <p className={s.empty}>{t.studentsEmpty}</p>
          : <ul className={s.studentBars}>{ranked.map((student) => {
            const percent = student.prompts_today / maxPrompts * 100;
            return <li key={student.id}>
              <span className={s.studentName}>
                <Link to={`/docente/alumnos/${student.id}`}>{student.nombre} {student.apellido}</Link>
                <small><span className="sr-only">{t.lastActivity}: </span>{student.last_activity ? formatDateTime(student.last_activity, locale) : t.never}</small>
              </span>
              <span className={s.barTrack} aria-hidden="true"><span className={s.barFill} style={{ width: `${percent}%`, opacity: student.prompts_today === 0 ? 0 : 0.45 + 0.55 * (percent / 100) }} /></span>
              <span className={s.barValue} aria-label={`${formatNumber(student.prompts_today, locale)} ${t.prompts}`}>{formatNumber(student.prompts_today, locale)}</span>
            </li>;
          })}</ul>}
      </section>
      <section className={s.detailCard} aria-labelledby="class-activity-topics">
        <h3 id="class-activity-topics">{t.topTopics}</h3>
        {activity.isPending ? <Skeleton height={150} /> : activity.isError ? errorState(activity.refetch)
          : topics.length === 0 ? <p className={s.empty}>{t.noTopics}</p>
          : <ol className={s.topicList}>{topics.map((topic, index) => <li key={topic.subject}>
            <span className={s.topicRank} aria-hidden="true">{index + 1}</span>
            <span className={s.topicName}>{topic.subject}</span>
            <span className={s.topicCount}>({formatNumber(topic.count, locale)})</span>
          </li>)}</ol>}
      </section>
    </div>
  </Card>;
}
