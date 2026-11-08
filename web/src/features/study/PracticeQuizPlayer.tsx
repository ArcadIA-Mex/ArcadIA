import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { messageForError, student } from '@/api';
import type { StudyAttempt, StudyItem } from '@/api';
import { formatDateTime, useI18n } from '@/i18n';
import { Button, FormError, MathText, Muted } from '@/ui';
import { answerKey } from '@shared/study/studyContract';
import { sourceLabel } from './studyFormat';
import s from './study.module.css';

type PracticeQuizItem = Extract<StudyItem, { kind: 'practice_quiz' }>;

/** Answer every question, check them all at once, and keep the score as the last attempt. */
export function PracticeQuizPlayer({ item }: { item: PracticeQuizItem }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const questions = item.content.questions;
  const [answers, setAnswers] = useState<Array<string | null>>(() => questions.map(() => null));
  const [result, setResult] = useState<StudyAttempt | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => student.studyAttempt(item.id, { answers }),
    onSuccess: (saved) => {
      qc.setQueryData(['student', 'study', item.id], saved);
      void qc.invalidateQueries({ queryKey: ['student', 'study'], exact: true });
      setResult(saved.lastAttempt);
      setError(null);
    },
    onError: (err) => setError(messageForError(err, t('errors.generic'), locale)),
  });

  function retry() {
    setAnswers(questions.map(() => null));
    setResult(null);
  }

  const previous = item.lastAttempt;
  return (
    <div className={s.player}>
      <div className={s.panel}>
        <p>{t('study.quiz.intro')}</p>
        {previous && !result && <Muted>{t('study.lastResult', { score: previous.score, total: previous.total })} · {formatDateTime(previous.submittedAt, locale)}</Muted>}
        {result && <p className={s.bigScore} role="status">{t('study.quiz.score', { score: result.score, total: result.total })}</p>}
      </div>
      <ol className={s.questions}>
        {questions.map((question, index) => {
          const given = answers[index] ?? null;
          const correct = given !== null && answerKey(given) === answerKey(question.answer);
          const sources = question.sources.map((source) => sourceLabel(t, source)).filter(Boolean);
          return (
            <li key={index} className={s.question}>
              <strong>{index + 1}. <MathText text={question.question} /></strong>
              <fieldset className={s.options} disabled={Boolean(result) || save.isPending}>
                <legend className="sr-only">{t('study.quiz.answerLegend', { n: index + 1 })}</legend>
                {question.options.map((option) => {
                  const mark = result ? (option === question.answer ? s.optionRight : option === given ? s.optionWrong : '') : '';
                  return (
                    <label key={option} className={`${s.option} ${mark}`}>
                      <input type="radio" name={`practice-${index}`} value={option} checked={given === option}
                        onChange={() => setAnswers((current) => current.map((answer, i) => (i === index ? option : answer)))} />
                      <MathText text={option} />
                    </label>
                  );
                })}
              </fieldset>
              {result && (
                <div className={s.feedback}>
                  {correct
                    ? <span className={s.right}><CheckCircle2 size={16} aria-hidden /> {t('study.quiz.correct')}</span>
                    : <span className={s.wrong}><XCircle size={16} aria-hidden /> {given === null ? t('study.quiz.noAnswer') : t('study.quiz.yourAnswer', { answer: given })}. {t('study.quiz.correctAnswer', { answer: question.answer })}</span>}
                  {question.explanation && <Muted>{t('study.quiz.explanation', { text: question.explanation })}</Muted>}
                  {sources.length > 0 && <Muted>{t('study.sources')}: {sources.join(' · ')}</Muted>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <FormError>{error}</FormError>
      <div>
        {result
          ? <Button variant="secondary" icon={<RotateCcw size={16} />} onClick={retry}>{t('study.quiz.retry')}</Button>
          : <Button onClick={() => save.mutate()} loading={save.isPending}>{save.isPending ? t('study.quiz.checking') : t('study.quiz.check')}</Button>}
      </div>
    </div>
  );
}
