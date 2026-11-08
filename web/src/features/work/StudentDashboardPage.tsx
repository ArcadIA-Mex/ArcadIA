import { useMemo } from 'react';
import { ArrowRight, BookOpen, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { student } from '@/api';
import type { StudentWorkAssignment, StudentWorkQuiz } from '@/api';
import { useAuth } from '@/auth';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import { QueryState } from '@/ui';
import flourish from '@/assets/teacher/flourish.svg';
import { DashboardHeroBackdrop } from '@/ui/DashboardHeroBackdrop';
import bookPhoto from '@/assets/figma/student-dashboard/subject-books.jpeg';
import flame from '@/assets/figma/student-dashboard/icon-8.svg';
import assignmentIcon from '@/assets/figma/student-dashboard/icon-6.svg';
import { DashboardChatPreview } from '@/ui/DashboardChatPreview';
import { overallProgress, subjectProgress } from './progress';
import type { SubjectProgress } from './progress';
import { lastReadPath, loadLastRead } from '@/features/explore/lastRead';
import s from './studentDashboard.module.css';
import { TodayCard } from './TodayCard';

type WorkItem = (StudentWorkAssignment & { kind: 'assignment' }) | (StudentWorkQuiz & { kind: 'quiz' });

export function StudentDashboardPage() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const stats = useQuery({ queryKey: ['student', 'stats'], queryFn: () => student.stats() });
  const books = useQuery({ queryKey: ['student', 'books'], queryFn: () => student.books() });
  const work = useQuery({ queryKey: ['student', 'work'], queryFn: () => student.work() });

  // Subjects come from the student's books (every grade has them), with progress from their own released grades.
  const subjects = useMemo(() => {
    const names = [...new Set((Array.isArray(books.data) ? books.data : []).map((book) => book.subject))];
    return subjectProgress(names, work.data).sort((a, b) => b.graded - a.graded || b.pending - a.pending);
  }, [books.data, work.data]);
  const overall = useMemo(() => overallProgress(subjects, work.data), [subjects, work.data]);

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
      <DashboardHeroBackdrop />
      <div className={s.heroCopy}>
        <div className={s.greeting}>
          <h1 id="student-greeting">{t('home.greeting', { name })}<img className={s.heroAccent} src={flourish} alt="" /></h1>
          <p>{t('home.student.weekSummary')}</p>
        </div>
      </div>
    </section>
    <div className={s.layout}>
      <div className={s.primary}>
        <h2 className={s.srOnly}>{locale === 'es' ? 'Inicio' : 'Home'}</h2>
        {/* The assistant comes first, then what's due today. */}
        <DashboardChatPreview />
        <TodayCard />
        <ContinueCard schoolId={user?.schoolId} userId={user?.id} locale={locale} />

        <section className={s.subjectSection} aria-labelledby="student-subjects">
          <div className={s.sectionHeading}>
            <h2 id="student-subjects">{t('home.student.mySubjects')}</h2>
            <Link to="/estudiante/notas" className={s.allLink}>{t('home.student.viewAll')} <ArrowRight size={16} /></Link>
          </div>
          <QueryState query={books}>
            {() => subjects.length === 0 ? <div className={s.empty}>{locale === 'es' ? 'Tu escuela todavía no tiene libros para tu grado.' : 'Your school has no books for your grade yet.'}</div> : <div className={s.subjectGrid}>
              {subjects.slice(0, 6).map((row, index) => <SubjectCard key={row.subject} row={row} index={index} locale={locale} />)}
            </div>}
          </QueryState>
        </section>
      </div>

      <aside className={s.sidebar}>
        <section className={s.streakCard} aria-label={t('home.student.streak')}>
          <div className={s.streakTop}><span className={s.flameBox}><img src={flame} alt="" /></span><div className={s.streakDetails}><p>{t('home.student.studyStreak')}</p><div className={s.streakBottom}><strong>{streak} <span>{t('home.student.days')}</span></strong><div className={s.streakDots} aria-hidden="true">{Array.from({ length: 5 }, (_, index) => <span key={index} className={index < Math.min(streak, 5) ? s.dotActive : undefined} />)}</div></div></div></div>
        </section>

        <ProgressCard overall={overall} locale={locale} />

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

        <section className={s.studyCard} aria-labelledby="student-study">
          <h2 id="student-study">{t('study.title')}</h2>
          <p>{t('study.linkText')}</p>
          <Link className={s.studyButton} to="/estudiante/estudio">{t('study.open')}</Link>
        </section>
      </aside>
    </div>
    {grade && <span className={s.srOnly}>{grade}</span>}
  </div>;
}

function SubjectCard({ row, index, locale }: { row: SubjectProgress; index: number; locale: 'es' | 'en' }) {
  const es = locale === 'es';
  const detail = row.average === null
    ? (es ? 'Sin calificaciones aún' : 'No grades yet')
    : (es ? `${row.graded} ${row.graded === 1 ? 'calificación' : 'calificaciones'}` : `${row.graded} ${row.graded === 1 ? 'grade' : 'grades'}`);
  const pending = row.pending ? (es ? ` · ${row.pending} ${row.pending === 1 ? 'pendiente' : 'pendientes'}` : ` · ${row.pending} to do`) : '';
  return <Link to={`/estudiante/materias/${encodeURIComponent(row.subject)}`} className={`${s.subjectCard} ${s[`subjectTint${index % 6}`]}`}>
    <h3>{row.subject}</h3>
    {index === 0 && <img className={s.subjectPhoto} src={bookPhoto} alt="" />}
    <p className={s.subjectDetail}>{detail}{pending}</p>
    <div className={s.progressRow}>
      <progress value={row.average ?? 0} max={100} aria-label={`${row.subject}: ${row.average === null ? detail : `${row.average}%`}`} />
      <span>{row.average === null ? '—' : `${row.average}%`}</span>
      <ChevronRight size={20} aria-hidden="true" />
    </div>
  </Link>;
}

/** "Mi progreso": the student's overall average and what they have handed in. */
function ProgressCard({ overall, locale }: { overall: ReturnType<typeof overallProgress>; locale: 'es' | 'en' }) {
  const es = locale === 'es';
  return <section className={s.progressCard} aria-labelledby="my-progress">
    <h2 id="my-progress">{es ? 'Mi progreso' : 'My progress'}</h2>
    <dl>
      <div><dt>{es ? 'Promedio' : 'Average'}</dt><dd>{overall.average === null ? '—' : `${overall.average}%`}</dd></div>
      <div><dt>{es ? 'Tareas entregadas' : 'Tasks handed in'}</dt><dd>{overall.delivered}</dd></div>
      <div><dt>{es ? 'Cuestionarios' : 'Quizzes done'}</dt><dd>{overall.quizzesDone}</dd></div>
    </dl>
  </section>;
}

function WorkRow({ item, locale }: { item: WorkItem; locale: 'es' | 'en' }) {
  const { t } = useI18n();
  const href = item.kind === 'assignment' ? `/estudiante/trabajo/tarea/${item.id}` : `/estudiante/trabajo/quiz/${item.id}`;
  const date = item.kind === 'assignment' ? item.due_at : null;
  return <li><Link to={href} className={s.workRow}><span className={s.workIcon}><img src={assignmentIcon} alt="" /></span><span className={s.workCopy}><strong>{item.title}</strong><span>{item.subject} · {date ? t('home.student.due', { date: formatDate(date, locale, { day: 'numeric', month: 'short' }) }) : t(`home.student.${item.kind}`)}</span></span><ChevronRight size={19} aria-hidden="true" /></Link></li>;
}

/** "Continúa donde te quedaste": the last unit and book page the student had open in this browser. */
function ContinueCard({ schoolId, userId, locale }: { schoolId?: string; userId?: string; locale: 'es' | 'en' }) {
  const last = useMemo(() => loadLastRead(schoolId, userId), [schoolId, userId]);
  if (!last) return null;
  const es = locale === 'es';
  const where = [last.book, last.page != null ? (es ? `pág. ${last.page}` : `p. ${last.page}`) : null].filter(Boolean).join(' · ');
  return <section className={s.continueCard} aria-labelledby="continue-reading">
    <span className={s.continueIcon} aria-hidden="true"><BookOpen size={26} /></span>
    <div className={s.continueCopy}>
      <h2 id="continue-reading">{es ? 'Continúa donde te quedaste' : 'Pick up where you left off'}</h2>
      <strong>{last.unitName}</strong>
      <span>{where}</span>
    </div>
    <Link className={s.continueButton} to={lastReadPath(last)}>{es ? 'Continuar' : 'Continue'} <ArrowRight size={16} aria-hidden="true" /></Link>
  </section>;
}
