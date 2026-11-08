import type { AssistantAction, AssistantIntent } from '@shared/assistant/contract';
import { ApiError, messageForError } from '@/api';
import type { Locale, MessageKey } from '@/i18n';

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** Failure codes from the generation services reuse the wizards' `errors.*` copy. */
const FAILURE_KEYS: Record<string, MessageKey> = {
  book_content_missing: 'errors.bookContentMissing',
  book_topic_not_in_index: 'errors.bookTopicNotInIndex',
  book_topic_content_missing: 'errors.bookTopicContentMissing',
  book_topic_off_topic: 'errors.bookTopicOffTopic',
  book_unit_content_missing: 'errors.bookUnitContentMissing',
  book_description_content_missing: 'errors.bookDescriptionContentMissing',
  class_unavailable: 'assistant.errors.classUnavailable',
  generation_failed: 'assistant.errors.generationFailed',
  ai_unavailable: 'assistant.errors.aiUnavailable',
  interrupted: 'assistant.errors.interrupted',
  resolver_invalid: 'assistant.errors.resolverInvalid',
};

/** Codes the assistant routes answer with before a turn exists. */
const REQUEST_KEYS: Record<string, MessageKey> = {
  assistant_busy: 'assistant.errors.busy',
  assistant_invalid: 'assistant.errors.invalid',
  class_not_found: 'assistant.errors.classNotFound',
  chat_not_found: 'assistant.errors.chatNotFound',
};

const UNAVAILABLE_KEYS: Partial<Record<AssistantIntent, MessageKey>> = {
  create_lesson_plan: 'assistant.unavailable.create_lesson_plan',
  create_study_plan: 'assistant.unavailable.create_study_plan',
  create_presentation: 'assistant.unavailable.create_presentation',
  edit_resource: 'assistant.unavailable.edit_resource',
  open_resource: 'assistant.unavailable.open_resource',
};

const WORKING_KEYS: Partial<Record<AssistantIntent, MessageKey>> = {
  create_quiz: 'assistant.working.quiz',
  create_assignment: 'assistant.working.task',
  answer: 'assistant.working.answer',
};

export function failureMessage(t: Translate, errorCode: string | undefined, action?: AssistantAction) {
  const key = errorCode ? FAILURE_KEYS[errorCode] : undefined;
  const topic = action?.assumptions.topic;
  return t(key ?? 'errors.generic', { ...(topic ? { topic } : {}), ...action?.errorParams });
}

export function unavailableMessage(t: Translate, action: AssistantAction) {
  const resource = action.result?.resource;
  if (resource?.type === 'wizard') return t(resource.kind === 'asignacion' ? 'assistant.unavailable.useWizardAsignacion' : 'assistant.unavailable.useWizardExamen');
  const intent = typeof action.errorParams?.intent === 'string' ? action.errorParams.intent as AssistantIntent : action.intent;
  return t(UNAVAILABLE_KEYS[intent] ?? 'assistant.unavailable.other');
}

export const workingMessage = (t: Translate, intent: AssistantIntent) => t(WORKING_KEYS[intent] ?? 'assistant.working.other');

/** A send that never became a turn: the assistant's own codes first, then the app's usual copy. */
export function requestErrorMessage(t: Translate, error: unknown, locale: Locale) {
  const code = error instanceof ApiError ? (error.body as { errorCode?: unknown } | null)?.errorCode : undefined;
  const key = typeof code === 'string' ? REQUEST_KEYS[code] : undefined;
  return key ? t(key) : messageForError(error, t('errors.generic'), locale);
}
