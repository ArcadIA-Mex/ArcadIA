import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, NotebookPen, Timer } from 'lucide-react';
import type { StudentWorkAssignment, StudentWorkQuiz } from '@/api';
import { student } from '@/api';
import { formatDate, useI18n } from '@/i18n';
import { nowSeconds } from '@/lib/time';
import { Badge, QueryState, Tabs } from '@/ui';
import styles from './studentWork.module.css';
import flourish from '@/assets/figma/student-notes/hero-decoration.svg';

type WorkStatus = 'pending' | 'submitted' | 'graded';

export function StudentWorkPage() {
  const { t } = useI18n();
  const work = useQuery({ queryKey: ['student', 'work'], queryFn: () => student.work() });

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}><div className={styles.heroText}><h1>{t('work.title')}<img className={styles.heroAccent} src={flourish} alt="" /></h1><p>{t('work.subtitle')}</p></div></div>
      </section>
      <QueryState query={work}>
        {(data) => (
          <div className={styles.layout}>
            <main className={styles.sections}>
              <WorkSection kind="assignment" items={data.assignments} />
              <WorkSection kind="quiz" items={data.quizzes} />
            </main>
            <aside className={styles.islands}>
              <section className={styles.summaryIsland}>
                <div className={styles.islandIcon}><CalendarDays size={26} aria-hidden="true" /></div>
                <div><h2>{t('work.title')}</h2><p>{t('work.assignmentsTitle')} · {data.assignments.filter(item => !item.submission_id).length}</p><p>{t('work.quizzesTitle')} · {data.quizzes.filter(item => !item.submitted_at).length}</p></div>
              </section>
              <section className={styles.aiIsland}>
                <h2>{t('home.student.aiTitle')}</h2>
                <p>{t('home.student.aiText')}</p>
                <Link to="/estudiante/agentes">{t('home.student.openAssistant')}</Link>
              </section>
            </aside>
          </div>
        )}
      </QueryState>
    </div>
  );
}

function WorkSection({ kind, items }: { kind: 'assignment'; items: StudentWorkAssignment[] } | { kind: 'quiz'; items: StudentWorkQuiz[] }) {
  const { t } = useI18n();
  const [status, setStatus] = useState<WorkStatus>('pending');
  const filtered = items.filter((item) => getStatus(kind, item) === status);
  const title = kind === 'assignment' ? t('work.assignmentsTitle') : t('work.quizzesTitle');

  return (
    <section className={styles.section} aria-labelledby={`${kind}-work-title`}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle} id={`${kind}-work-title`}>{title}</h2>
        <Tabs
          label={title}
          value={status}
          onChange={setStatus}
          tabs={(['pending', 'submitted', 'graded'] as const).map((value) => ({ value, label: t(`work.tabs.${value}`) }))}
        />
      </div>
      {filtered.length === 0 ? (
        <div className={styles.empty}>
          <h3>{t(`work.empty.${status}`)}</h3>
          <p>{t('work.emptyText')}</p>
        </div>
      ) : (
        <ul className={styles.list} aria-label={title}>
          {filtered
            .slice()
            .sort((a, b) => sortTime(kind, a, status) - sortTime(kind, b, status))
            .map((item) => <WorkRow key={item.id} kind={kind} item={item} status={status} />)}
        </ul>
      )}
    </section>
  );
}

function getStatus(kind: 'assignment' | 'quiz', item: StudentWorkAssignment | StudentWorkQuiz): WorkStatus {
  if (kind === 'assignment') {
    const assignment = item as StudentWorkAssignment;
    if (!assignment.submission_id) return 'pending';
    return assignment.status === 'graded' && assignment.score !== null ? 'graded' : 'submitted';
  }
  const quiz = item as StudentWorkQuiz;
  if (!quiz.submitted_at) return 'pending';
  return quiz.score !== null ? 'graded' : 'submitted';
}

function sortTime(kind: 'assignment' | 'quiz', item: StudentWorkAssignment | StudentWorkQuiz, status: WorkStatus) {
  if (kind === 'assignment') {
    const assignment = item as StudentWorkAssignment;
    return status === 'pending' ? assignment.due_at ?? assignment.created_at : assignment.submitted_at ?? assignment.created_at;
  }
  const quiz = item as StudentWorkQuiz;
  return status === 'pending' ? quiz.created_at : quiz.submitted_at ?? quiz.created_at;
}

function WorkRow({ kind, item, status }: { kind: 'assignment' | 'quiz'; item: StudentWorkAssignment | StudentWorkQuiz; status: WorkStatus }) {
  const { t, locale } = useI18n();
  const assignment = kind === 'assignment' ? item as StudentWorkAssignment : null;
  const quiz = kind === 'quiz' ? item as StudentWorkQuiz : null;
  const href = `/estudiante/trabajo/${kind === 'assignment' ? 'tarea' : 'quiz'}/${item.id}`;
  const due = assignment?.due_at ?? null;
  const score = item.score;
  const max = assignment?.max_score ?? quiz?.total ?? 100;
  const now = nowSeconds();

  return (
    <li>
      <Link to={href} className={styles.item}>
        <span className={`${styles.iconBox} ${kind === 'quiz' ? styles.quizIcon : styles.assignmentIcon}`} aria-hidden>
          {kind === 'quiz' ? <Timer size={18} /> : <NotebookPen size={18} />}
        </span>
        <span className={styles.itemText}>
          <span className={styles.itemTitle}>{item.title}</span>
          <span className={styles.itemMeta}>{t(kind === 'quiz' ? 'work.quiz' : 'work.assignment')} · {t('work.from', { subject: item.subject, teacher: `${item.teacher_nombre} ${item.teacher_apellido}` })}</span>
        </span>
        {status === 'pending' && due ? <Badge tone={due < now ? 'danger' : 'warning'}>{t(due < now ? 'work.overdue' : 'work.due', { date: formatDate(due, locale, { day: 'numeric', month: 'short' }) })}</Badge>
          : status === 'submitted' ? <Badge tone="info">{t('work.pendingReview')}</Badge>
          : status === 'graded' && score !== null ? <span className={styles.score}>{t('work.score', { score, max })}</span>
          : null}
      </Link>
    </li>
  );
}
