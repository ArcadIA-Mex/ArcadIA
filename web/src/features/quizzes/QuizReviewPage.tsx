import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { teacher } from '@/api';
import type { TeacherQuizHistoryAttempt } from '@/api';
import { formatDateTime, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { EmptyState, QueryState, Table } from '@/ui';

/** Read-only results from the live quiz-history contract. */
export function QuizReviewPage() {
  const { id = '' } = useParams();
  const { t, locale } = useI18n();
  const history = useQuery({ queryKey: ['teacher', 'quiz-history', id], queryFn: () => teacher.quizHistory({ quizId: id }) });
  const columns: Column<TeacherQuizHistoryAttempt>[] = [
    { key: 'student', header: t('quizGen.colStudent'), render: a => <Link to={`/docente/alumnos/${encodeURIComponent(a.student_id)}`}>{a.student_nombre} {a.student_apellido}</Link> },
    { key: 'score', header: t('quizGen.colScore'), render: a => `${a.score} / ${a.total}`, numeric: true },
    { key: 'date', header: t('quizGen.colCreated'), render: a => formatDateTime(a.submitted_at, locale) },
  ];
  const selectedQuiz = history.data?.quizzes.find(q => q.id === id);
  return <TeacherFrame surface title={selectedQuiz?.title ?? t('quizGen.title')}
    subtitle={selectedQuiz ? `${selectedQuiz.subject} · ${selectedQuiz.group_name}` : undefined}
    back={{ to: '/docente/quizzes', label: t('quizGen.title'), current: selectedQuiz?.title ?? t('quizGen.title') }}><QueryState query={history}>{data => {
    const quiz = data.quizzes.find(q => q.id === id);
    if (!quiz) return <EmptyState title={locale === 'es' ? 'Cuestionario no encontrado' : 'Quiz not found'} />;
    return <Table caption={t('quizGen.attemptsCaption')} columns={columns} rows={data.attempts} rowKey={a => a.id} emptyText={t('users.empty')} />;
  }}</QueryState></TeacherFrame>;
}
