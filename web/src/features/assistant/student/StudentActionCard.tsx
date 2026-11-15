import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CheckCircle2, Lightbulb } from 'lucide-react';
import { studentResourcePath, type StudentAssistantAction, type StudentAssistantTurn, type StudentResourceRef } from '@shared/assistant/studentContract';
import { ApiError, messageForError } from '@/api';
import { useI18n, type Locale, type MessageKey } from '@/i18n';
import { Badge, RichText, Spinner, buttonClass } from '@/ui';
import { FailureCard, SourceList } from '../shared/ActionCard';
import { ClarificationCard } from '../shared/ClarificationCard';
import s from '../shared/assistant.module.css';

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** Failure codes of student actions and turns. Generation codes reuse the app's `errors.*` copy. */
const FAILURE_KEYS: Record<string, MessageKey> = {
  book_content_missing: 'errors.bookContentMissing',
  book_topic_not_in_index: 'errors.bookTopicNotInIndex',
  book_topic_content_missing: 'errors.bookTopicContentMissing',
  study_generation_failed: 'errors.studyGenerationFailed',
  study_full: 'errors.studyFull',
  study_topic_required: 'errors.studyTopicRequired',
  study_subject_not_found: 'errors.studySubjectNotFound',
  study_section_not_found: 'errors.studySectionNotFound',
  resource_not_found: 'studentAssistant.errors.notFound',
  resource_changed: 'studentAssistant.errors.changed',
  generation_failed: 'assistant.errors.generationFailed',
  ai_unavailable: 'assistant.errors.aiUnavailable',
  interrupted: 'assistant.errors.interrupted',
  resolver_invalid: 'assistant.errors.resolverInvalid',
  scope_unavailable: 'studentAssistant.errors.scopeUnavailable',
  // Stored on turns from before the answer flow; new turns use the two codes below.
  external_sources_off: 'studentAssistant.errors.externalOff',
  not_in_textbooks: 'studentAssistant.errors.notInTextbooks',
  no_source_found: 'studentAssistant.errors.noSourceFound',
};

/** Codes the route answers with before a turn exists. */
const REQUEST_KEYS: Record<string, MessageKey> = {
  assistant_busy: 'studentAssistant.errors.busy',
  assistant_invalid: 'assistant.errors.invalid',
  chat_not_found: 'assistant.errors.chatNotFound',
  subject_not_found: 'studentAssistant.errors.subjectNotFound',
  section_not_found: 'studentAssistant.errors.sectionNotFound',
  work_not_found: 'studentAssistant.errors.workNotFound',
  daily_limit: 'studentAssistant.errors.dailyLimit',
  ai_disabled: 'studentAssistant.errors.aiDisabled',
};

const WORKING_KEYS: Record<StudentAssistantAction['intent'], MessageKey> = {
  answer: 'studentAssistant.working.answer',
  open_work: 'studentAssistant.working.open',
  open_section: 'studentAssistant.working.open',
  open_study_item: 'studentAssistant.working.open',
  create_practice_quiz: 'studentAssistant.working.practice_quiz',
  create_flashcards: 'studentAssistant.working.flashcards',
  create_study_plan: 'studentAssistant.working.study_plan',
  edit_study_item: 'studentAssistant.working.edit',
};

export function studentFailureMessage(t: Translate, errorCode: string | undefined, action?: StudentAssistantAction) {
  const key = errorCode ? FAILURE_KEYS[errorCode] : undefined;
  const topic = action?.assumptions.topic;
  return t(key ?? 'errors.generic', { ...(topic ? { topic } : {}), ...action?.errorParams });
}

export function studentRequestError(t: Translate, error: unknown, locale: Locale) {
  const code = error instanceof ApiError ? (error.body as { errorCode?: unknown } | null)?.errorCode : undefined;
  const key = typeof code === 'string' ? REQUEST_KEYS[code] : undefined;
  return key ? t(key) : messageForError(error, t('errors.generic'), locale);
}

function openLabel(t: Translate, ref: StudentResourceRef) {
  if (ref.type === 'study_item') return t('studentAssistant.card.openStudy');
  if (ref.type === 'textbook_section') return t('studentAssistant.card.openSection');
  return ref.kind === 'quiz' ? t('studentAssistant.card.openQuiz') : t('studentAssistant.card.openTask');
}

function Facts({ action }: { action: StudentAssistantAction }) {
  const { t } = useI18n();
  const { assumptions, result } = action;
  const facts: Array<[string, string | number]> = [];
  if (assumptions.subject && !action.intent.startsWith('open_')) facts.push([t('studentAssistant.card.subject'), assumptions.subject]);
  if (assumptions.sectionTitle) facts.push([t('studentAssistant.card.section'), assumptions.sectionTitle]);
  if (assumptions.topic && !action.intent.startsWith('open_')) facts.push([t('studentAssistant.card.topic'), assumptions.topic]);
  if (result?.size !== undefined && result.resource?.type === 'study_item') {
    facts.push([t('studentAssistant.card.size'), t(`study.sizeMany.${result.resource.kind}`, { n: result.size })]);
  }
  if (!facts.length) return null;
  return <dl className={s.facts}>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function Done({ title, badge, children }: { title: string; badge?: string; children: ReactNode }) {
  return <div className={s.card}>
    <div className={s.cardHead}><CheckCircle2 size={18} aria-hidden="true" className={s.ok} /><h3>{title}</h3>{badge && <Badge>{badge}</Badge>}</div>
    {children}
  </div>;
}

interface Props {
  action: StudentAssistantAction;
  onSend: (text: string) => void;
  onRetry: () => void;
  retry?: unknown;
  busy: boolean;
}

/** One action of a student turn: working, an answer (or a hint), a link to what it made or found, or a failure. */
export function StudentActionCard({ action, onSend, onRetry, retry, busy }: Props) {
  const { t } = useI18n();
  const { result } = action;
  if (action.status === 'pending' || action.status === 'processing') {
    const label = t(WORKING_KEYS[action.intent]);
    return <div className={s.card}><p className={s.working}><Spinner label={label} /><span aria-hidden="true">{label}</span></p><Facts action={action} /></div>;
  }
  if (action.status === 'completed' && result?.answer) {
    const hint = result.answer.mode === 'pista';
    return <div className={s.answerCard}>
      {hint && <p className={s.note}><Lightbulb size={16} aria-hidden="true" /> <strong>{t('studentAssistant.hint.badge')}</strong> {t('studentAssistant.hint.note')}</p>}
      <RichText text={result.answer.text} />
      <SourceList sources={result.answer.sources} />
    </div>;
  }
  const resource = result?.resource;
  if (action.status === 'completed' && resource) {
    const link = <Link className={buttonClass('primary', { size: 'sm' })} to={studentResourcePath(resource)}>{openLabel(t, resource)}</Link>;
    const title = result.title || openLabel(t, resource);
    if (action.intent === 'edit_study_item') {
      return <Done title={title} badge={t('studentAssistant.card.edited')}>
        <p>{result.change === 'add' && result.added !== undefined ? t('studentAssistant.card.added', { n: result.added }) : t('studentAssistant.card.rewritten')}</p>
        <Facts action={action} />{link}
      </Done>;
    }
    if (action.intent.startsWith('open_')) return <Done title={title}><p>{t('studentAssistant.card.found')}</p>{link}</Done>;
    return <Done title={title} badge={resource.type === 'study_item' ? t(`study.kinds.${resource.kind}`) : undefined}>
      <Facts action={action} /><p className={s.note}>{t('studentAssistant.card.savedNote')}</p>{link}
    </Done>;
  }
  return <FailureCard message={studentFailureMessage(t, action.errorCode, action)} suggestions={action.suggestions ?? []}
    retryable={action.retryable} onSend={onSend} onRetry={onRetry} retry={retry} busy={busy}><Facts action={action} /></FailureCard>;
}

/** The body of a student turn: thinking, a question back, a refusal, a failure, or one card per action. */
export function StudentTurnBody({ turn, busy, onSend, onRetry, retry }: { turn: StudentAssistantTurn; busy: boolean; onSend: (text: string) => void; onRetry: () => void; retry?: unknown }) {
  const { t } = useI18n();
  if (turn.status === 'resolving') return <p className={s.working}><Spinner label={t('assistant.thinking')} /><span aria-hidden="true">{t('assistant.thinking')}</span></p>;
  if (turn.status === 'clarify' && turn.clarification) return <ClarificationCard clarification={turn.clarification} onSend={onSend} busy={busy} />;
  if (turn.errorCode === 'out_of_scope') return <div className={s.answerCard}><p>{t('studentAssistant.outOfScope')}</p></div>;
  // A message that suggests self-harm or danger: fixed help lines, never an error card or an answer.
  if (turn.errorCode === 'crisis_support') return <div className={s.answerCard} role="note"><p>{t('studentAssistant.crisis')}</p></div>;
  if (!turn.actions.length) {
    return <FailureCard message={studentFailureMessage(t, turn.errorCode)} suggestions={[]} retryable={turn.status === 'failed'}
      onSend={onSend} onRetry={onRetry} retry={retry} busy={busy} />;
  }
  return <div className={s.actions}>
    {turn.actions.map(action => <StudentActionCard key={action.id} action={action} onSend={onSend} onRetry={onRetry} retry={retry} busy={busy} />)}
  </div>;
}
