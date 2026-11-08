import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { student, messageForError } from '@/api';
import type { StudentQuizDetail } from '@/api';
import { formatDateTime, useI18n } from '@/i18n';
import { AskForHelp } from '@/features/assistant/student/AskForHelp';
import { BackLink, Badge, Button, Card, CardHeader, FormError, MathText, Muted, PageHeader, QueryState, Stack, TextArea, useConfirm } from '@/ui';
import { withoutOwnNumber } from '@/features/drafts/questionText';
import styles from './work.module.css';
import layout from './studentLayout.module.css';

export function StudentQuizPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const detail = useQuery({ queryKey: ['student', 'quiz', id], queryFn: () => student.quiz(id) });

  return (
    <Stack className={layout.container}>
      <QueryState query={detail}>
        {(value) => <><BackLink to="/estudiante/trabajo" current={value.title}>{t('quizTake.back')}</BackLink><QuizContent key={`${value.id}:${value.attempt?.submitted_at ?? 'new'}`} detail={value} /></>}
      </QueryState>
    </Stack>
  );
}

function QuizContent({ detail }: { detail: StudentQuizDetail }) {
  const { t } = useI18n();
  useEffect(() => { document.title = `ArcadIA · ${detail.title}`; }, [detail.title]);
  return (
    <>
      <PageHeader overline={detail.subject} title={detail.title} subtitle={t('quizTake.questions', { n: detail.questions.length })}
        actions={<AskForHelp workId={detail.id} subject={detail.subject} />} />
      {detail.attempt ? <QuizResult detail={detail} /> : <QuizForm detail={detail} />}
    </>
  );
}

function QuizForm({ detail }: { detail: StudentQuizDetail }) {
  const { t, locale } = useI18n();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState(() => detail.questions.map(() => ''));
  const [error, setError] = useState('');
  const submit = useMutation({
    mutationFn: () => student.submitQuiz(detail.id, answers),
    onSuccess: () => {
      setError('');
      void queryClient.invalidateQueries({ queryKey: ['student'] });
    },
    onError: (err) => setError(messageForError(err, t('errors.generic'))),
  });

  async function onSubmit() {
    const missing = answers.filter((answer) => !answer.trim()).length;
    const confirmed = await confirm({
      title: t('quizTake.confirmTitle'),
      message: missing ? t('quizTake.confirmMissing', { n: missing }) : t('quizTake.confirmBody'),
      confirmLabel: t('quizTake.submit'),
    });
    if (confirmed) submit.mutate();
  }

  function updateAnswer(index: number, value: string) {
    setAnswers((current) => current.map((answer, questionIndex) => questionIndex === index ? value : answer));
  }

  return (
    <Stack gap={5}>
      <Card>
        <Stack gap={2}>
          <p>{locale === 'es' ? 'Responde todas las preguntas y entrega tu cuestionario cuando termines.' : 'Answer the questions and submit your quiz when you are finished.'}</p>
          <Muted>{locale === 'es' ? 'Después de entregarlo no podrás cambiar tus respuestas.' : 'You cannot change your answers after submitting.'}</Muted>
        </Stack>
      </Card>
      <ol className={styles.questions}>
        {detail.questions.map((question, index) => (
          <li key={index} className={styles.question}>
            <strong>{index + 1}. <MathText text={withoutOwnNumber(question.pregunta, index + 1)} /></strong>
            {question.opciones.length > 0 ? (
              <fieldset className={styles.options}>
                <legend className="sr-only">{`${t('quizTake.yourAnswer')} (${index + 1})`}</legend>
                {question.opciones.map((option) => (
                  <label key={option} className={styles.option}>
                    <input type="radio" name={`quiz-${index}`} value={option} checked={answers[index] === option} onChange={() => updateAnswer(index, option)} />
                    <MathText text={option} />
                  </label>
                ))}
              </fieldset>
            ) : (
              <TextArea label={`${t('quizTake.yourAnswer')} (${index + 1})`} placeholder={t('quizTake.answerPh')} rows={3} value={answers[index] ?? ''} onChange={(event) => updateAnswer(index, event.target.value)} disabled={submit.isPending} />
            )}
          </li>
        ))}
      </ol>
      <FormError>{error}</FormError>
      <div><Button onClick={onSubmit} loading={submit.isPending}>{submit.isPending ? t('quizTake.submitting') : t('quizTake.submit')}</Button></div>
    </Stack>
  );
}

function QuizResult({ detail }: { detail: StudentQuizDetail }) {
  const { t, locale } = useI18n();
  const attempt = detail.attempt!;
  return (
    <Stack gap={5}>
      <Card>
        <CardHeader title={t('quizTake.result')} action={<Muted>{formatDateTime(attempt.submitted_at, locale)}</Muted>} />
        <p className={styles.bigScore}>{t('quizTake.score', { score: attempt.score, total: attempt.total })}</p>
      </Card>
      <ol className={styles.questions}>
        {detail.questions.map((question, index) => {
          const answer = question.student_answer ?? attempt.answers?.[index] ?? '';
          const correct = question.respuesta !== undefined && answer.trim().toLowerCase() === question.respuesta.trim().toLowerCase();
          return (
            <li key={index} className={styles.question}>
              <strong>{index + 1}. <MathText text={withoutOwnNumber(question.pregunta, index + 1)} /></strong>
              <span className={styles.given}>{answer ? <MathText text={answer} /> : '—'}</span>
              {question.respuesta !== undefined && (
                <span className={correct ? styles.right : styles.wrong}>{correct ? t('quizTake.correct') : t('quizTake.correctAnswer', { answer: question.respuesta })}</span>
              )}
              {question.explicacion && <Muted>{t('quizTake.explanation')}: <MathText text={question.explicacion} /></Muted>}
            </li>
          );
        })}
      </ol>
      <Badge tone="info">{t('quizTake.submitted')}</Badge>
    </Stack>
  );
}
