import { useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, Send } from 'lucide-react';
import { messageForError } from '@/api';
import type { QuizAttemptReview, QuizReview } from '@/api/proposed';
import { quizReview } from '@/api/proposed';
import { STATUS_TONE } from '@/features/assignments/reviewStatus';
import reviewStyles from '@/features/assignments/review.module.css';
import { formatDateTime, gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Badge, BackLink, Button, Card, CardHeader, EmptyState, Muted, PageHeader, QueryState, Row, Split, Stack, Table, useConfirm, useToast } from '@/ui';
import { AttemptPanel } from './AttemptPanel';
import { attemptScore } from './score';

/** US-05 quiz review: open answers are AI drafts until the teacher approves and releases them. */
export function QuizReviewPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('intento');
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const data = useQuery({ queryKey: ['quiz-review', id], queryFn: () => quizReview.get(id) });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['quiz-review', id] });
    void qc.invalidateQueries({ queryKey: ['teacher', 'quiz-history'] });
  };

  const approveAll = useMutation({
    mutationFn: () => quizReview.approveDrafts(id),
    onSuccess: (r) => {
      toast.success(t('quizReview.approvedAll', { n: r.approved }));
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const releaseAll = useMutation({
    mutationFn: () => quizReview.releaseApproved(id),
    onSuccess: (r) => {
      toast.success(t('quizReview.releasedAll', { n: r.released }));
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const select = (attemptId: string | null) =>
    setParams(
      (p) => {
        if (attemptId) p.set('intento', attemptId);
        else p.delete('intento');
        return p;
      },
      { replace: true },
    );

  return (
    <Stack>
      <BackLink to="/docente/quizzes">{t('quizReview.back')}</BackLink>
      <QueryState query={data}>
        {(d) => {
          const { quiz, attempts } = d;
          const count = (status: QuizAttemptReview['status']) => attempts.filter((a) => a.status === status).length;
          const drafts = count('draft');
          const approved = count('approved');
          const selected = attempts.find((a) => a.id === selectedId) ?? null;
          const total = d.questions.length;

          async function onReleaseAll() {
            const ok = await confirm({ title: t('quizReview.releaseAllTitle', { n: approved }), message: t('quizReview.releaseAllBody'), confirmLabel: t('quizReview.releaseAll') });
            if (ok) releaseAll.mutate();
          }

          const columns: Column<QuizAttemptReview>[] = [
            {
              key: 'student',
              header: t('quizReview.colStudent'),
              render: (a) => (
                <button type="button" className={reviewStyles.linkButton} onClick={() => select(a.id)} aria-label={`${t('quizReview.open')} ${a.nombre} ${a.apellido}`}>
                  {a.nombre} {a.apellido}
                </button>
              ),
            },
            { key: 'status', header: t('quizReview.colStatus'), render: (a) => <Badge tone={STATUS_TONE[a.status]}>{t(`reviewStatus.${a.status}`)}</Badge> },
            { key: 'mcq', header: t('quizReview.colMcq'), numeric: true, render: (a) => `${a.mcq_score} / ${total - a.open.length}` },
            {
              key: 'final',
              header: t('quizReview.colFinal'),
              numeric: true,
              render: (a) => (a.status === 'approved' || a.status === 'released' ? `${attemptScore(a)} / ${total}` : '—'),
            },
            {
              key: 'submitted',
              header: t('quizReview.colSubmitted'),
              render: (a) => (
                <Row gap={2}>
                  {formatDateTime(a.submitted_at, locale)}
                  {a.auto_submitted && <Badge tone="warning">{t('quizReview.autoSubmitted')}</Badge>}
                </Row>
              ),
            },
          ];

          return (
            <>
              <PageHeader
                overline={`${t(gradeKey(quiz.grade))} · ${quiz.group_name} · ${quiz.subject}`}
                title={`${quiz.title} · ${quiz.topic}`}
                subtitle={
                  <>
                    {quiz.time_limit_minutes ? t('quizReview.limit', { n: quiz.time_limit_minutes }) : t('quizReview.noLimit')}
                    {' · '}
                    {t('quizReview.summary', { submitted: attempts.length, total: quiz.class_size, released: count('released') })}
                  </>
                }
                actions={
                  <Row gap={2}>
                    <Button variant="secondary" icon={<CheckCheck size={16} />} onClick={() => approveAll.mutate()} loading={approveAll.isPending} disabled={!drafts}>
                      {t('quizReview.approveAll')}
                    </Button>
                    <Button icon={<Send size={16} />} onClick={onReleaseAll} loading={releaseAll.isPending} disabled={!approved}>
                      {t('quizReview.releaseAll')}
                    </Button>
                  </Row>
                }
              />
              {attempts.length === 0 ? (
                <EmptyState title={t('quizReview.empty')} text={t('quizReview.emptyText')} />
              ) : (
                <>
                  <Split>
                    <Stack gap={3}>
                      <Table caption={t('quizReview.caption')} columns={columns} rows={attempts} rowKey={(a) => a.id} emptyText="" />
                      <Muted>{t('quizReview.draftsNever')}</Muted>
                    </Stack>
                    {selected ? (
                      <AttemptPanel
                        key={`${selected.id}:${selected.status}:${selected.open.map((g) => `${g.score}:${g.feedback}`).join('|')}`}
                        data={d}
                        attempt={selected}
                        onClose={() => select(null)}
                      />
                    ) : (
                      <span />
                    )}
                  </Split>
                  <QuestionResults data={d} />
                </>
              )}
            </>
          );
        }}
      </QueryState>
    </Stack>
  );
}

/** Which questions the class missed: multiple-choice hit rate, or the average reviewed open score. */
function QuestionResults({ data }: { data: QuizReview }) {
  const { t } = useI18n();
  const rows = data.questions.map((q, i) => {
    if (q.type === 'mcq') {
      const correct = data.attempts.filter((a) => a.answers[i] === q.respuesta).length;
      return { i, q, result: data.attempts.length ? t('quizReview.pctCorrect', { pct: Math.round((correct / data.attempts.length) * 100) }) : t('quizReview.noData') };
    }
    const grades = data.attempts.flatMap((a) => a.open.filter((g) => g.question_index === i));
    const reviewed = grades.filter((g) => g.score !== null);
    const pending = grades.length - reviewed.length;
    const avg = reviewed.length ? Math.round((reviewed.reduce((s, g) => s + (g.score ?? 0), 0) / reviewed.length) * 100) / 100 : null;
    const parts = [avg !== null ? t('quizReview.avgScore', { avg }) : null, pending ? t('quizReview.toReview', { n: pending }) : null].filter(Boolean);
    return { i, q, result: parts.length ? parts.join(' · ') : t('quizReview.noData') };
  });
  const columns: Column<(typeof rows)[number]>[] = [
    { key: 'q', header: t('quizReview.colQuestion'), render: (r) => `${r.i + 1}. ${r.q.pregunta}` },
    { key: 'type', header: t('quizReview.colType'), render: (r) => <Badge tone={r.q.type === 'open' ? 'info' : 'neutral'}>{r.q.type === 'open' ? t('quizGen.open') : t('quizGen.mcq')}</Badge> },
    { key: 'result', header: t('quizReview.colResult'), render: (r) => r.result },
  ];
  return (
    <Card>
      <CardHeader title={t('quizReview.questionsTitle')} />
      <Table caption={t('quizReview.questionsCaption')} columns={columns} rows={rows} rowKey={(r) => String(r.i)} emptyText="" />
    </Card>
  );
}
