import { useMemo } from 'react';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { student } from '@/api';
import type { StudentWorkAssignment, StudentWorkQuiz } from '@/api';
import { useAuth } from '@/auth';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import { QueryState } from '@/ui';
import roundMascot from '@/assets/figma/student-dashboard/hero-round.png';
import bookMascot from '@/assets/figma/student-dashboard/hero-book.png';
import bookPhoto from '@/assets/figma/student-dashboard/subject-books.jpeg';
import flame from '@/assets/figma/student-dashboard/icon-8.svg';
import assignmentIcon from '@/assets/figma/student-dashboard/icon-6.svg';
import { DashboardChatPreview } from '@/ui/DashboardChatPreview';
import s from './studentDashboard.module.css';

type WorkItem = (StudentWorkAssignment & { kind: 'assignment' }) | (StudentWorkQuiz & { kind: 'quiz' });

export function StudentDashboardPage() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const stats = useQuery({ queryKey: ['student', 'stats'], queryFn: () => student.stats() });
  const schedule = useQuery({ queryKey: ['student', 'schedule'], queryFn: () => student.schedule() });
  const work = useQuery({ queryKey: ['student', 'work'], queryFn: () => student.work() });

  const subjects = useMemo(() => {
    const seen = new Set<string>();
    const list = Array.isArray(schedule.data) ? schedule.data : [];
    return list.filter((book) => {
      if (seen.has(book.subject)) return false;
      seen.add(book.subject);
      return true;
    });
  }, [schedule.data]);

  const pendingWork = useMemo<WorkItem[]>(() => {
    const assignments: WorkItem[] = (work.data?.assignments ?? [])
      .filter((item) => item.submission_id === null)
      .map((item) => ({ ...item, kind: 'assignment' as const }));
    const quizzes: WorkItem[] = (work.data?.quizzes ?? [])
      .filter((item) => item.submitted_at === null)
      .map((item) => ({ ...item, kind: 'quiz' as const }));
    return [...assignments, ...quizzes].sort((a, b) => {
      const aTime = a.kind === 'assignment' ? (a.due_at ?? a.created_at) : a.created_at;
      const bTime = b.kind === 'assignment' ? (b.due_at ?? b.created_at) : b.created_at;
      return aTime - bTime;
    }).slice(0, 4);
  }, [work.data]);

  const name = user?.nombre ?? '';
  const grade = user?.grade ? `${t(gradeKey(user.grade))}${user.groupName ? ` · ${user.groupName}` : ''}` : '';
  const streak = stats.data?.streak ?? 0;

  return <div className={s.page}>
    <section className={s.hero} aria-labelledby="student-greeting">
      <span className={s.heroShape} aria-hidden="true" />
      <div className={s.heroCopy}>
        <div className={s.greeting}>
          <h1 id="student-greeting">{t('home.greeting', { name })}</h1>
          <p>{t('home.student.weekSummary')}</p>
        </div>
        <div className={s.mascotGroup} aria-hidden="true"><img className={s.heroRound} src={roundMascot} alt="" /><img className={s.heroBook} src={bookMascot} alt="" /></div>
      </div>
    </section>
    <div className={s.layout}>
      <div className={s.primary}>
        <h2 className={s.srOnly}>{locale === 'es' ? 'Inicio' : 'Home'}</h2>
        <DashboardChatPreview />

        <section className={s.subjectSection} aria-labelledby="student-subjects">
          <div className={s.sectionHeading}>
            <h2 id="student-subjects">{t('home.student.mySubjects')}</h2>
            <Link to="/estudiante/notas" className={s.allLink}>{t('home.student.viewAll')} <ArrowRight size={16} /></Link>
          </div>
          <QueryState query={schedule}>
            {() => subjects.length === 0 ? <div className={s.empty}>{t('home.student.subjectsEmpty')}</div> : <div className={s.subjectGrid}>
              {subjects.map((book, index) => <SubjectCard key={book.subject} book={book} index={index} />)}
            </div>}
          </QueryState>
        </section>
      </div>

      <aside className={s.sidebar}>
        <section className={s.streakCard} aria-label={t('home.student.streak')}>
          <div className={s.streakTop}><span className={s.flameBox}><img src={flame} alt="" /></span><div className={s.streakDetails}><p>{t('home.student.studyStreak')}</p><div className={s.streakBottom}><strong>{streak} <span>{t('home.student.days')}</span></strong><div className={s.streakDots} aria-hidden="true">{Array.from({ length: 5 }, (_, index) => <span key={index} className={index < Math.min(streak, 5) ? s.dotActive : undefined} />)}</div></div></div></div>
        </section>

        <section className={s.nextCard} aria-labelledby="next-work">
          <div className={s.sectionHeading}><h2 id="next-work">{t('home.student.nextTask')}</h2><Link to="/estudiante/trabajo" className={s.allLink}>{t('home.student.viewAll')} <ArrowRight size={16} /></Link></div>
          <QueryState query={work}>
            {() => pendingWork.length === 0 ? <p className={s.empty}>{t('home.student.pendingEmpty')}</p> : <ul className={s.workList}>{pendingWork.map((item) => <WorkRow key={`${item.kind}-${item.id}`} item={item} locale={locale} />)}</ul>}
          </QueryState>
        </section>

        <section className={s.aiCard}>
          <h2>{t('home.student.aiTitle')}</h2>
          <p>{t('home.student.aiText')}</p>
          <Link className={s.aiButton} to="/estudiante/agentes">{t('home.student.openAssistant')}</Link>
        </section>
      </aside>
    </div>
    {grade && <span className={s.srOnly}>{grade}</span>}
  </div>;
}

function SubjectCard({ book, index }: { book: { subject: string }; index: number }) {
  return <Link to={`/estudiante/materias/${encodeURIComponent(book.subject)}`} className={`${s.subjectCard} ${s[`subjectTint${index % 6}`]}`}>
    <h3>{book.subject}</h3>
    {index === 0 && <img className={s.subjectPhoto} src={bookPhoto} alt="" />}
    <div className={s.progressRow}><progress value={68} max={100} aria-label={`${book.subject}: 68%`} /><span>68%</span><ChevronRight size={20} aria-hidden="true" /></div>
  </Link>;
}

function WorkRow({ item, locale }: { item: WorkItem; locale: 'es' | 'en' }) {
  const { t } = useI18n();
  const href = item.kind === 'assignment' ? `/estudiante/trabajo/tarea/${item.id}` : `/estudiante/trabajo/quiz/${item.id}`;
  const date = item.kind === 'assignment' ? item.due_at : null;
  return <li><Link to={href} className={s.workRow}><span className={s.workIcon}><img src={assignmentIcon} alt="" /></span><span className={s.workCopy}><strong>{item.title}</strong><span>{item.subject} · {date ? t('home.student.due', { date: formatDate(date, locale, { day: 'numeric', month: 'short' }) }) : t(`home.student.${item.kind}`)}</span></span><ChevronRight size={19} aria-hidden="true" /></Link></li>;
}
