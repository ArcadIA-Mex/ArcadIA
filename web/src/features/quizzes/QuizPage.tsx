import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Timer } from 'lucide-react';
import type { StudentQuizDetail } from '@/api';
import { ApiError, messageForError, student } from '@/api';
import type { StudentQuizExtras } from '@/api/proposed';
import { quizAttempts } from '@/api/proposed';
import { formatDateTime, useI18n } from '@/i18n';
import { storage } from '@/lib/storage';
import { BackLink, Badge, Button, Card, CardHeader, FormError, Muted, PageHeader, QueryState, Stack, TextArea, useConfirm, useToast } from '@/ui';
import { cx } from '@/ui/cx';
import styles from './quizzes.module.css';

type Detail = StudentQuizDetail & StudentQuizExtras;

export function QuizPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const detail = useQuery({ queryKey: ['student', 'quiz', id], queryFn: () => student.quiz(id) as Promise<Detail> });

  return (
    <Stack>
      <BackLink to="/estudiante/trabajo">{t('quizTake.back')}</BackLink>
      <QueryState query={detail}>
        {(d) => (
          <>
            <PageHeader overline={d.subject} title={d.title} subtitle={t('quizTake.questions', { n: d.questions.length })} />
            {d.attempt ? <Result d={d} /> : d.session ? <InProgress key={d.session.started_at} d={d} /> : <Intro d={d} />}
          </>
        )}
      </QueryState>
    </Stack>
  );
}

function Intro({ d }: { d: Detail }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const start = useMutation({
    mutationFn: () => quizAttempts.start(d.id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['student', 'quiz', d.id] }),
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });
  return (
    <Card>
      <Stack gap={4}>
        <p>{d.time_limit_minutes ? t('quizTake.startNote', { n: d.time_limit_minutes }) : t('quizTake.startNoLimit')}</p>
        <div>
          <Button onClick={() => start.mutate()} loading={start.isPending}>
            {t('quizTake.start')}
          </Button>
        </div>
      </Stack>
    </Card>
  );
}

function formatClock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function InProgress({ d }: { d: Detail }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const storageKey = `arcadia.quiz.${d.id}`;
  const [answers, setAnswers] = useState<string[]>(() => storage.getJson<string[]>(storageKey) ?? d.questions.map(() => ''));
  const answersRef = useRef(answers);
  const [expiredMsg, setExpiredMsg] = useState<string | null>(null);
  // Server clock offset so the countdown follows the server deadline, not the device clock.
  const [offset] = useState(() => (d.session ? d.session.server_now - Date.now() / 1000 : 0));
  const deadline = d.session?.deadline_at ?? null;
  const [now, setNow] = useState(() => Date.now() / 1000 + offset);
  const autoSubmitted = useRef(false);

  // Keep answers across a refresh, and let the auto-submit timer read the latest ones.
  useEffect(() => {
    answersRef.current = answers;
    storage.set(storageKey, JSON.stringify(answers));
  }, [answers, storageKey]);

  const submit = useMutation({
    mutationFn: (list: string[]) => student.submitQuiz(d.id, list),
    onSuccess: () => {
      storage.remove(storageKey);
      toast.success(t('quizTake.submitted'));
      void qc.invalidateQueries({ queryKey: ['student'] });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        setExpiredMsg(t('quizTake.expired'));
        void qc.invalidateQueries({ queryKey: ['student', 'quiz', d.id] });
      } else toast.error(messageForError(err, t('errors.generic')));
    },
  });

  const remaining = deadline === null ? null : deadline - now;

  useEffect(() => {
    if (deadline === null) return;
    const timer = window.setInterval(() => {
      const current = Date.now() / 1000 + offset;
      setNow(current);
      if (current >= deadline && !autoSubmitted.current) {
        autoSubmitted.current = true;
        toast.show(t('quizTake.timeUp'));
        submit.mutate(answersRef.current);
      }
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline, offset]);

  async function onSubmit() {
    const missing = answers.filter((a) => !a.trim()).length;
    const ok = await confirm({
      title: t('quizTake.confirmTitle'),
      message: missing ? t('quizTake.confirmMissing', { n: missing }) : t('quizTake.confirmBody'),
      confirmLabel: t('quizTake.submit'),
    });
    if (ok) submit.mutate(answers);
  }

  return (
    <Stack gap={5}>
      {remaining !== null && (
        <div className={styles.timer} role="timer" aria-label={t('quizTake.timeLeft')}>
          <span>
            <Timer size={18} aria-hidden /> {t('quizTake.timeLeft')}
          </span>
          <span className={cx(styles.clock, remaining < 60 && styles.clockLow)} aria-live={remaining < 60 ? 'polite' : 'off'}>
            {formatClock(remaining)}
          </span>
        </div>
      )}
      <FormError>{expiredMsg}</FormError>
      <ol className={styles.questions}>
        {d.questions.map((q, i) => (
          <li key={i} className={styles.question}>
            <strong>
              {i + 1}. {q.pregunta}
            </strong>
            {d.question_types[i] === 'open' || q.opciones.length === 0 ? (
              <TextArea
                label={`${t('quizTake.yourAnswer')} (${i + 1})`}
                placeholder={t('quizTake.answerPh')}
                rows={3}
                value={answers[i] ?? ''}
                onChange={(e) => setAnswers((a) => a.map((x, j) => (j === i ? e.target.value : x)))}
              />
            ) : (
              <fieldset className={styles.options}>
                <legend className="sr-only">{`${t('quizTake.yourAnswer')} (${i + 1})`}</legend>
                {q.opciones.map((opt) => (
                  <label key={opt} className={styles.option}>
                    <input type="radio" name={`quiz-${i}`} checked={answers[i] === opt} onChange={() => setAnswers((a) => a.map((x, j) => (j === i ? opt : x)))} />
                    {opt}
                  </label>
                ))}
              </fieldset>
            )}
          </li>
        ))}
      </ol>
      <div>
        <Button onClick={onSubmit} loading={submit.isPending} disabled={!!expiredMsg}>
          {submit.isPending ? t('quizTake.submitting') : t('quizTake.submit')}
        </Button>
      </div>
    </Stack>
  );
}

function Result({ d }: { d: Detail }) {
  const { t, locale } = useI18n();
  const a = d.attempt!;
  const results = d.open_results;
  return (
    <Stack gap={5}>
      <Card>
        <CardHeader title={t('quizTake.result')} action={<Muted>{formatDateTime(a.submitted_at, locale)}</Muted>} />
        {results ? (
          <p className={styles.score}>{t('quizTake.finalScore', { score: a.score + results.reduce((s, r) => s + r.score, 0), total: d.questions.length })}</p>
        ) : (
          <p className={styles.score}>{t('quizTake.score', { score: a.score, total: a.total })}</p>
        )}
        {d.open_pending && <Badge tone="info">{t('quizTake.openPending')}</Badge>}
      </Card>
      <ol className={styles.questions}>
        {d.questions.map((q, i) => {
          const given = q.student_answer ?? a.answers?.[i] ?? '';
          const open = d.question_types[i] === 'open' || q.opciones.length === 0;
          const correct = !open && given === q.respuesta;
          const result = results?.find((r) => r.question_index === i);
          return (
            <li key={i} className={styles.question}>
              <strong>
                {i + 1}. {q.pregunta}
              </strong>
              <span className={styles.given}>{given || '—'}</span>
              {open && result ? (
                <>
                  <Badge tone={result.score === 1 ? 'success' : result.score > 0 ? 'warning' : 'danger'}>{t('quizTake.openScore', { score: result.score })}</Badge>
                  {result.feedback && (
                    <Muted>
                      {t('quizTake.teacherNote')}: {result.feedback}
                    </Muted>
                  )}
                </>
              ) : open ? (
                <Muted>{t('quizTake.openPending')}</Muted>
              ) : (
                <span className={correct ? styles.right : styles.wrong}>{correct ? t('quizTake.correct') : t('quizTake.correctAnswer', { answer: q.respuesta ?? '' })}</span>
              )}
              {q.explicacion && (
                <Muted>
                  {t('quizTake.explanation')}: {q.explicacion}
                </Muted>
              )}
            </li>
          );
        })}
      </ol>
    </Stack>
  );
}
