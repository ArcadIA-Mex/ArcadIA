import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, X } from 'lucide-react';
import { messageForError, teacher } from '@/api';
import type { OpenAnswerResult, QuizAttemptReview, QuizReview } from '@/api/proposed';
import { OPEN_SCORES, quizReview } from '@/api/proposed';
import { STATUS_TONE } from '@/features/assignments/reviewStatus';
import styles from '@/features/assignments/review.module.css';
import { formatDateTime, useI18n } from '@/i18n';
import { Badge, Button, Card, CardHeader, Muted, Row, Select, Stack, TextArea, useConfirm, useToast } from '@/ui';
import { attemptScore } from './score';

/**
 * Review one quiz attempt (US-05). Multiple-choice answers are already scored; the teacher
 * grades each open answer from the AI draft. The parent keys this by attempt and saved state.
 */
export function AttemptPanel({ data, attempt, onClose }: { data: QuizReview; attempt: QuizAttemptReview; onClose: () => void }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [grades, setGrades] = useState<OpenAnswerResult[]>(() =>
    attempt.open.map((g) => ({ question_index: g.question_index, score: g.score ?? g.ai_score ?? 0, feedback: g.feedback ?? g.ai_feedback ?? '' })),
  );
  const name = `${attempt.nombre} ${attempt.apellido}`;
  const total = data.questions.length;
  const reviewed = attempt.status === 'approved' || attempt.status === 'released';

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['quiz-review', data.quiz.id] });
    void qc.invalidateQueries({ queryKey: ['teacher', 'quiz-history'] });
  };

  const approve = useMutation({
    mutationFn: () => quizReview.approve(attempt.id, grades),
    onSuccess: () => {
      toast.success(t('quizReview.approved'));
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const release = useMutation({
    mutationFn: () => quizReview.release(attempt.id),
    onSuccess: () => {
      toast.success(t('quizReview.released'));
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const retake = useMutation({
    mutationFn: () => teacher.deleteQuizAttempt(attempt.id),
    onSuccess: () => {
      toast.success(t('quizReview.retakeDone', { name }));
      onClose();
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  async function onRetake() {
    if (await confirm({ title: t('quizReview.retakeTitle', { name }), message: t('quizReview.retakeBody'), confirmLabel: t('quizReview.retake'), destructive: true })) {
      retake.mutate();
    }
  }

  const set = (questionIndex: number, patch: Partial<OpenAnswerResult>) =>
    setGrades((list) => list.map((g) => (g.question_index === questionIndex ? { ...g, ...patch } : g)));
  const preview = attempt.mcq_score + grades.reduce((s, g) => s + g.score, 0);

  return (
    <Card className={styles.panel} aria-label={t('quizReview.panelTitle', { name })}>
      <CardHeader
        title={name}
        action={
          <Button variant="ghost" size="sm" onClick={onClose} aria-label={t('ui.close')}>
            <X size={16} />
          </Button>
        }
      />
      <Row gap={2}>
        <Badge tone={STATUS_TONE[attempt.status]}>{t(`reviewStatus.${attempt.status}`)}</Badge>
        {attempt.auto_submitted && <Badge tone="warning">{t('quizReview.autoSubmitted')}</Badge>}
        <Muted>{formatDateTime(attempt.submitted_at, locale)}</Muted>
      </Row>

      <ol className={styles.answers}>
        {data.questions.map((q, i) => {
          const given = attempt.answers[i] ?? '';
          const grade = grades.find((g) => g.question_index === i);
          const draft = attempt.open.find((g) => g.question_index === i);
          return (
            <li key={i} className={styles.answer}>
              <span className={styles.qText}>
                {i + 1}. {q.pregunta}
              </span>
              <span className={styles.studentAnswer}>{given || <em>{t('quizReview.noAnswer')}</em>}</span>
              {q.type === 'mcq' ? (
                <span className={given === q.respuesta ? styles.right : styles.wrong}>
                  {given === q.respuesta ? t('work.correct') : t('review.correctAnswer', { answer: q.respuesta })}
                </span>
              ) : grade ? (
                <Stack gap={2}>
                  {q.explicacion && <Muted>{`${t('quizGen.guide')}: ${q.explicacion}`}</Muted>}
                  {draft?.ai_score !== null && draft?.ai_score !== undefined && (
                    <div className={styles.draftBox}>
                      <strong>{t('quizReview.aiDraft', { score: draft.ai_score })}</strong>
                      {draft.ai_feedback && <Muted>{draft.ai_feedback}</Muted>}
                    </div>
                  )}
                  <Select
                    label={`${t('quizReview.score')} (${i + 1})`}
                    value={String(grade.score)}
                    disabled={attempt.status === 'released'}
                    onChange={(e) => set(i, { score: Number(e.target.value) })}
                    options={OPEN_SCORES.map((s) => ({ value: String(s), label: t('quizReview.scoreOption', { n: s }) }))}
                  />
                  <TextArea
                    label={`${t('quizReview.feedback')} (${i + 1})`}
                    rows={2}
                    value={grade.feedback ?? ''}
                    readOnly={attempt.status === 'released'}
                    onChange={(e) => set(i, { feedback: e.target.value })}
                  />
                </Stack>
              ) : null}
            </li>
          );
        })}
      </ol>

      <p className={styles.final}>{t('quizReview.finalScore', { score: attempt.status === 'released' ? attemptScore(attempt) : preview, total })}</p>

      {attempt.open.length === 0 ? (
        <Muted>{t('quizReview.mcqOnly')}</Muted>
      ) : (
        <Row gap={2}>
          {attempt.status !== 'released' && (
            <Button variant={reviewed ? 'secondary' : 'primary'} onClick={() => approve.mutate()} loading={approve.isPending}>
              {reviewed ? t('quizReview.saveApproved') : t('quizReview.approve')}
            </Button>
          )}
          {attempt.status === 'approved' && (
            <Button onClick={() => release.mutate()} loading={release.isPending}>
              {t('quizReview.release')}
            </Button>
          )}
        </Row>
      )}
      {attempt.status === 'released' && attempt.released_at && <Muted>{t('quizReview.releasedAt', { date: formatDateTime(attempt.released_at, locale) })}</Muted>}
      <Muted>{t('quizReview.draftsNever')}</Muted>
      <div>
        <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={onRetake} loading={retake.isPending}>
          {t('quizReview.retake')}
        </Button>
      </div>
    </Card>
  );
}
