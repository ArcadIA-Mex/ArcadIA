import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AlertCircle, CheckCircle2, Clock, RotateCcw } from 'lucide-react';
import { resourcePath, type AssistantAction, type AssistantSource } from '@shared/assistant/contract';
import { messageForError } from '@/api';
import { useI18n } from '@/i18n';
import { Badge, Button, FormError, RichText, Spinner, buttonClass } from '@/ui';
import { failureMessage, unavailableMessage, workingMessage } from './copy';
import s from './assistant.module.css';

interface Props {
  action: AssistantAction;
  /** Sends a suggestion's text as the teacher's next message. */
  onSend: (text: string) => void;
  onRetry: () => void;
  /** `null` while a retry runs, the error when it failed. */
  retry?: unknown;
  busy: boolean;
}

export function SourceList({ sources }: { sources: AssistantSource[] }) {
  const { t } = useI18n();
  if (!sources.length) return null;
  return <small className={s.sources}>{t('assistant.sources')}: {sources.map(source =>
    source.pagina ? t('assistant.source', { book: source.libro, page: source.pagina }) : source.libro).join('; ')}</small>;
}

/** One action of a turn: working, a saved draft with its link, an answer, unavailable or failed. */
export function ActionCard({ action, onSend, onRetry, retry, busy }: Props) {
  const { t } = useI18n();
  const { assumptions, result } = action;

  if (action.status === 'pending' || action.status === 'processing') {
    return <div className={s.card}>
      <p className={s.working}><Spinner label={workingMessage(t, action.intent)} /><span aria-hidden="true">{workingMessage(t, action.intent)}</span></p>
      <Assumptions action={action} />
    </div>;
  }

  if (action.status === 'completed' && result?.answer) {
    return <div className={s.answerCard}>
      <RichText text={result.answer.text} />
      <SourceList sources={result.answer.sources} />
    </div>;
  }

  if (action.status === 'completed' && result?.resource?.type === 'assessment_draft') {
    const quiz = result.resource.kind === 'cuestionario' || result.resource.kind === 'examen';
    return <div className={s.card}>
      <div className={s.cardHead}>
        <CheckCircle2 size={18} aria-hidden="true" className={s.ok} />
        <h3>{result.title ?? (quiz ? t('assistant.card.reviewQuiz') : t('assistant.card.reviewTask'))}</h3>
        <Badge>{t('assistant.card.draft')}</Badge>
      </div>
      <dl className={s.facts}>
        {assumptions.classLabel && <div><dt>{t('assistant.card.class')}</dt><dd>{assumptions.classLabel}</dd></div>}
        {assumptions.topic && <div><dt>{t('assistant.card.topic')}</dt><dd>{assumptions.topic}</dd></div>}
        {result.questionCount !== undefined && <div><dt>{t('assistant.card.questions')}</dt><dd>{result.questionCount}</dd></div>}
      </dl>
      <p className={s.note}>{t('assistant.card.draftNote')}</p>
      <Link className={buttonClass('primary', { size: 'sm' })} to={resourcePath(result.resource)}>
        {quiz ? t('assistant.card.reviewQuiz') : t('assistant.card.reviewTask')}
      </Link>
    </div>;
  }

  if (action.status === 'unavailable') {
    const wizard = result?.resource?.type === 'wizard' ? result.resource : null;
    return <div className={s.card}>
      <div className={s.cardHead}><Clock size={18} aria-hidden="true" className={s.muted} /><h3>{t('assistant.unavailable.title')}</h3></div>
      <p>{unavailableMessage(t, action)}</p>
      {wizard && <Link className={buttonClass('secondary', { size: 'sm' })} to={resourcePath(wizard)}>
        {wizard.kind === 'asignacion' ? t('assistant.unavailable.openAsignacion') : t('assistant.unavailable.openExamen')}
      </Link>}
    </div>;
  }

  // Failed, or completed without anything to show (treated as a failure, never as success).
  return <FailureCard message={failureMessage(t, action.errorCode, action)} suggestions={action.suggestions ?? []}
    retryable={action.retryable} onSend={onSend} onRetry={onRetry} retry={retry} busy={busy}>
    <Assumptions action={action} />
  </FailureCard>;
}

export function FailureCard({ message, suggestions, retryable, onSend, onRetry, retry, busy, children }: {
  message: string; suggestions: string[]; retryable: boolean; onSend: (text: string) => void; onRetry: () => void; retry?: unknown; busy: boolean; children?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const retrying = retry === null;
  return <div className={s.card}>
    <div className={s.cardHead}><AlertCircle size={18} aria-hidden="true" className={s.bad} /><h3>{t('assistant.failedTitle')}</h3></div>
    <p>{message}</p>
    {children}
    {!!suggestions.length && <div className={s.options}>
      <span>{t('assistant.suggestions')}</span>
      {suggestions.map(text => <button key={text} type="button" className={s.option} disabled={busy} onClick={() => onSend(text)}>{text}</button>)}
    </div>}
    {retryable && <Button size="sm" variant="secondary" icon={<RotateCcw size={16} />} loading={retrying} disabled={busy} onClick={onRetry}>{t('assistant.retry')}</Button>}
    {retry !== undefined && retry !== null && <FormError>{messageForError(retry, t('errors.generic'), locale)}</FormError>}
  </div>;
}

function Assumptions({ action }: { action: AssistantAction }) {
  const { t } = useI18n();
  const { classLabel, topic } = action.assumptions;
  if (!classLabel && !topic) return null;
  return <dl className={s.facts}>
    {classLabel && <div><dt>{t('assistant.card.class')}</dt><dd>{classLabel}</dd></div>}
    {topic && <div><dt>{t('assistant.card.topic')}</dt><dd>{topic}</dd></div>}
  </dl>;
}
