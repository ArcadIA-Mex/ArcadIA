import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AlertCircle, CheckCircle2, Clock, RotateCcw } from 'lucide-react';
import { resourcePath, type AssistantAction, type AssistantSource, type ResourceRef } from '@shared/assistant/contract';
import { messageForError } from '@/api';
import { useI18n } from '@/i18n';
import { Badge, Button, FormError, RichText, Spinner, buttonClass, useThrottledCallback } from '@/ui';
import { failureMessage, openLabel, unavailableMessage, workingMessage } from './copy';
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
  return <>
    <small className={s.sources}>{t('assistant.sources')}: {sources.map((source, index) => {
      const label = source.pagina ? t('assistant.source', { book: source.libro, page: source.pagina }) : source.libro;
      return <Fragment key={`${index}-${source.url ?? source.libro}`}>
        {index > 0 && '; '}
        {/* Web pages open in a new tab; a textbook source is plain text. */}
        {source.url ? <a href={source.url} target="_blank" rel="noopener noreferrer">{label}</a> : label}
        {source.externa && ` (${t('assistant.unverified')})`}
      </Fragment>;
    })}</small>
    {/* A source outside our verified library: say plainly it can be wrong. */}
    {sources.some(source => source.externa) && <small role="note" className={s.sources}>{t('assistant.externalDisclaimer')}</small>}
  </>;
}

function OpenLink({ resource, variant = 'primary' }: { resource: ResourceRef; variant?: 'primary' | 'secondary' }) {
  const { t } = useI18n();
  return <Link className={buttonClass(variant, { size: 'sm' })} to={resourcePath(resource)}>{openLabel(t, resource)}</Link>;
}

/** What the card is about: class, topic, files, size. Only the facts the action has. */
function Facts({ action }: { action: AssistantAction }) {
  const { t } = useI18n();
  const { assumptions, result } = action;
  const minutes = result?.minutes ?? assumptions.minutes;
  const files = assumptions.files ?? [];
  // Textbooks the result came from; for files, the chips above already name them.
  const books = files.length ? [] : result?.books ?? [];
  const facts: Array<[string, string | number]> = [];
  if (assumptions.classLabel) facts.push([t('assistant.card.class'), assumptions.classLabel]);
  if (assumptions.resourceTitle && action.intent === 'edit_resource') facts.push([t('assistant.card.resource'), assumptions.resourceTitle]);
  if (assumptions.topic && action.intent !== 'open_resource') facts.push([t('assistant.card.topic'), assumptions.topic]);
  if (result?.questionCount !== undefined) facts.push([t('assistant.card.questions'), result.questionCount]);
  if (minutes) facts.push([t('assistant.card.minutes'), t('assistant.card.minutesValue', { n: minutes })]);
  if (files.length) facts.push([t('assistant.card.files'), files.join(', ')]);
  if (books.length) facts.push([t('assistant.card.basedOn'), books.join(', ')]);
  if (!facts.length) return null;
  return <dl className={s.facts}>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function Done({ title, badge, children }: { title: string; badge?: string; children: ReactNode }) {
  return <div className={s.card}>
    <div className={s.cardHead}>
      <CheckCircle2 size={18} aria-hidden="true" className={s.ok} />
      <h3>{title}</h3>
      {badge && <Badge>{badge}</Badge>}
    </div>
    {children}
  </div>;
}

/** One action of a turn: working, a saved result with its link, an answer, unavailable or failed. */
export function ActionCard({ action, onSend, onRetry, retry, busy }: Props) {
  const { t } = useI18n();
  const { result } = action;

  if (action.status === 'pending' || action.status === 'processing') {
    return <div className={s.card}>
      <p className={s.working}><Spinner label={workingMessage(t, action.intent)} /><span aria-hidden="true">{workingMessage(t, action.intent)}</span></p>
      <Facts action={action} />
    </div>;
  }

  if (action.status === 'completed' && result?.answer) {
    return <div className={s.answerCard}>
      <RichText text={result.answer.text} />
      <SourceList sources={result.answer.sources} />
    </div>;
  }

  const resource = result?.resource;
  if (action.status === 'completed' && resource && resource.type !== 'wizard') {
    const lesson = resource.type === 'lesson_plan';
    const draft = resource.type === 'assessment_draft';
    const published = resource.type === 'quiz' || resource.type === 'assignment';
    const fallback = openLabel(t, resource);

    if (action.intent === 'edit_resource') {
      return <Done title={result.title ?? fallback} badge={t('assistant.card.edited')}>
        {result.change === 'add_questions'
          ? result.added !== undefined && <p>{t('assistant.card.added', { n: result.added })}</p>
          : <p>{t('assistant.card.rewritten')}</p>}
        {/* The published one is untouched: say so, or the teacher may think students now see the change. */}
        {result.copiedFromPublished && <p className={s.note}>{t('assistant.card.copiedFromPublished')}</p>}
        <Facts action={action} />
        <p className={s.note}>{lesson ? t('assistant.card.lessonNote') : t('assistant.card.draftNote')}</p>
        <OpenLink resource={resource} />
      </Done>;
    }

    if (action.intent === 'open_resource') {
      return <Done title={result.title ?? fallback} badge={lesson ? t('assistant.card.lessonBadge') : published ? t('assistant.card.published') : draft ? t('assistant.card.draft') : undefined}>
        <p>{t('assistant.card.found')}</p>
        <OpenLink resource={resource} />
      </Done>;
    }

    if (lesson) {
      return <Done title={result.title ?? fallback} badge={t('assistant.card.lessonBadge')}>
        <Facts action={action} />
        <p className={s.note}>{t('assistant.card.lessonNote')}</p>
        <OpenLink resource={resource} />
      </Done>;
    }

    if (draft) {
      return <Done title={result.title ?? fallback} badge={t('assistant.card.draft')}>
        <Facts action={action} />
        <p className={s.note}>{t('assistant.card.draftNote')}</p>
        <OpenLink resource={resource} />
      </Done>;
    }
  }

  if (action.status === 'unavailable') {
    const wizard = result?.resource?.type === 'wizard' ? result.resource : null;
    return <div className={s.card}>
      <div className={s.cardHead}><Clock size={18} aria-hidden="true" className={s.muted} /><h3>{t('assistant.unavailable.title')}</h3></div>
      <p>{unavailableMessage(t, action)}</p>
      {wizard && <OpenLink resource={wizard} variant="secondary" />}
    </div>;
  }

  // Failed, or completed without anything to show (treated as a failure, never as success).
  return <FailureCard message={failureMessage(t, action.errorCode, action)} suggestions={action.suggestions ?? []}
    retryable={action.retryable} onSend={onSend} onRetry={onRetry} retry={retry} busy={busy}>
    <Facts action={action} />
    {/* For example an edit of something already published: open what it became. */}
    {action.status === 'failed' && resource && resource.type !== 'wizard' && <OpenLink resource={resource} variant="secondary" />}
  </FailureCard>;
}

export function FailureCard({ message, suggestions, retryable, onSend, onRetry, retry, busy, children }: {
  message: string; suggestions: string[]; retryable: boolean; onSend: (text: string) => void; onRetry: () => void; retry?: unknown; busy: boolean; children?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const retrying = retry === null;
  const send = useThrottledCallback(onSend);
  return <div className={s.card}>
    <div className={s.cardHead}><AlertCircle size={18} aria-hidden="true" className={s.bad} /><h3>{t('assistant.failedTitle')}</h3></div>
    <p>{message}</p>
    {children}
    {!!suggestions.length && <div className={s.options}>
      <span>{t('assistant.suggestions')}</span>
      {suggestions.map(text => <button key={text} type="button" className={s.option} disabled={busy} onClick={() => send(text)}>{text}</button>)}
    </div>}
    {retryable && <Button size="sm" variant="secondary" icon={<RotateCcw size={16} />} loading={retrying} disabled={busy} onClick={onRetry}>{t('assistant.retry')}</Button>}
    {retry !== undefined && retry !== null && <FormError>{messageForError(retry, t('errors.generic'), locale)}</FormError>}
  </div>;
}
