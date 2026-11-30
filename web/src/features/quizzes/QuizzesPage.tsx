import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import type { TeacherQuizHistoryAttempt, TeacherQuizHistoryQuiz } from '@/api';
import { messageForError, teacher } from '@/api';
import type { TeacherQuizHistoryExtras } from '@/api/proposed';
import { formatDate, formatDateTime, gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Badge, Button, buttonClass, EmptyState, QueryState, Stack, Table, useConfirm, useToast } from '@/ui';
import { ResourceFrame } from '@/features/teacher/ResourceFrame';

export function QuizzesPage() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const history = useQuery({ queryKey: ['teacher', 'quiz-history'], queryFn: () => teacher.quizHistory() });

  const remove = useMutation({
    mutationFn: (id: string) => teacher.deletePublishedQuiz(id),
    onSuccess: () => {
      toast.success(t('quizGen.deleted'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'quiz-history'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const quizColumns: Column<TeacherQuizHistoryQuiz & TeacherQuizHistoryExtras>[] = [
    {
      key: 'quiz',
      header: t('quizGen.colQuiz'),
      render: (q) => (
        <Link to={`/docente/quizzes/${q.id}`}>
          <strong>{q.title}</strong>
        </Link>
      ),
    },
    { key: 'class', header: t('quizGen.colClass'), render: (q) => `${t(gradeKey(q.grade))} · ${q.group_name} · ${q.subject}` },
    { key: 'attempts', header: t('quizGen.colAttempts'), numeric: true, render: (q) => q.attempt_count },
    {
      key: 'pending',
      header: t('quizGen.colPending'),
      numeric: true,
      render: (q) => (q.pending_review ? <Badge tone="info">{q.pending_review}</Badge> : '—'),
    },
    { key: 'created', header: t('quizGen.colCreated'), render: (q) => formatDate(q.created_at, locale) },
    {
      key: 'delete',
      header: '',
      render: (q) => (
        <Button
          variant="ghost"
          size="sm"
          loading={remove.isPending && remove.variables === q.id}
          disabled={remove.isPending}
          aria-label={`${t('quizGen.delete')} ${q.title} ${q.group_name}`}
          onClick={async () => {
            if (await confirm({ title: t('quizGen.deleteTitle', { title: q.title }), message: t('quizGen.deleteBody'), confirmLabel: t('quizGen.delete'), destructive: true })) {
              remove.mutate(q.id);
            }
          }}
        >
          <Trash2 size={16} />
        </Button>
      ),
    },
  ];
  const attemptColumns: Column<TeacherQuizHistoryAttempt>[] = [
    { key: 'student', header: t('quizGen.colStudent'), render: (a) => <strong>{`${a.student_nombre} ${a.student_apellido}`}</strong> },
    { key: 'quiz', header: t('quizGen.colQuiz'), render: (a) => `${a.quiz_title} · ${a.group_name}` },
    { key: 'score', header: t('quizGen.colScore'), numeric: true, render: (a) => `${a.score} / ${a.total}` },
    { key: 'date', header: t('quizGen.colCreated'), render: (a) => formatDateTime(a.submitted_at, locale) },
  ];

  return (
    <ResourceFrame title={t('quizGen.title')} subtitle={t('quizGen.subtitle')} current={t('quizGen.title')} actions={
      <Link to="/docente/quizzes/nuevo" className={buttonClass('primary')}>
        <Plus size={16} aria-hidden /> {t('quizGen.new')}
      </Link>
    }>
      <QueryState query={history}>
        {(h) =>
          h.quizzes.length === 0 ? (
            <EmptyState title={t('quizGen.empty')} text={t('quizGen.emptyText')} />
          ) : (
            <Stack gap={8}>
              <Table caption={t('quizGen.historyCaption')} columns={quizColumns} rows={h.quizzes} rowKey={(q) => q.id} emptyText="" />
              <Stack gap={3}>
                <h2>{t('quizGen.attemptsTitle')}</h2>
                <Table caption={t('quizGen.attemptsCaption')} columns={attemptColumns} rows={h.attempts} rowKey={(a) => a.id} emptyText={t('users.empty')} />
              </Stack>
            </Stack>
          )
        }
      </QueryState>
    </ResourceFrame>
  );
}
