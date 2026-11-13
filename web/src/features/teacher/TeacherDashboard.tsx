import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { teacher, upcomingAssignments } from '@/api/teacher';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { Button, Card, Skeleton } from '@/ui';
import { DashboardHeroBackdrop } from '@/ui/DashboardHeroBackdrop';
import { gradeName } from '@shared/classes/classLabel';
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
  const classes = useQuery({ queryKey: ['teacher', user?.id, 'classes'], queryFn: teacher.classes });
  const assignments = useQuery({ queryKey: ['teacher', user?.id, 'assignments'], queryFn: teacher.assignments });
  const upcoming = upcomingAssignments(assignments.data ?? []);
  const [now] = useState(nowSeconds);
  const retry = (action: () => void) => <div role="alert" className={s.state}><p>{t.loadError}</p><Button variant="secondary" onClick={action}>{t.retry}</Button></div>;
  return <TeacherLayout>
    <section className={s.hero}>
      <div className={s.greeting}><div className={s.heroText}><h1>{t.greeting} {user?.nombre}!<img className={s.heroAccent} src={flourish} alt="" /></h1><p>{t.summary}</p></div></div>
      <DashboardHeroBackdrop />
    </section>
    <div className={s.content}>
      {/* The assistant comes first: it is what sets ArcadIA apart, and the demo starts there. */}
      <div className={`${s.primary} ${s.assistantColumn}`}><DashboardChatPreview audience="teacher" /></div>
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
      {classes.isSuccess && assignments.isSuccess && <div className={s.attention}><AttentionPanel classes={classes.data} assignments={assignments.data} now={now} /></div>}
      <section aria-labelledby="teacher-classes-title" className={s.classes}>
        <div className={s.sectionHeading}><h2 id="teacher-classes-title">{t.classes}</h2>{!!classes.data?.length && <Link to="/docente/clases" className={s.all}>{t.all}<img src={arrow} alt="" /></Link>}</div>
        {classes.isPending ? <div role="status" aria-label={t.loading} className={s.classGrid}>{Array.from({length: 6}, (_, i) => <Skeleton key={i} height={205} />)}</div>
          : classes.isError ? retry(() => { void classes.refetch(); })
          : !classes.data.length ? <Card className={s.state}><h2>{t.noClasses}</h2><p>{t.noClassesBody}</p></Card>
          : <div className={s.classGrid}>{classes.data.slice(0, 6).map(cls => {
            const percent = cls.student_count > 0 ? Math.min(100, Math.max(0, (cls.active_week ?? 0) / cls.student_count * 100)) : 0;
            return <Link key={cls.id} to={`/docente/clases/${encodeURIComponent(cls.id)}`} className={s.classCard}>
              <h2>{cls.subject}</h2><p>{gradeName(cls.grade, locale)} · {cls.group_name}</p>
              <div className={s.cardBottom}>
                {cls.active_week !== undefined ? <progress max={100} value={percent} aria-label={`${cls.active_week} ${t.active}`} title={`${cls.active_week} ${t.active}`} /> : <span>{t.noActivity}</span>}
                <span>{cls.student_count} {cls.student_count === 1 ? t.studentCountOne : t.studentCount}</span><img className={s.cardChevron} src={cardChevron} alt="" />
              </div>
            </Link>;
          })}</div>}
      </section>
    </div>
  </TeacherLayout>;
}
