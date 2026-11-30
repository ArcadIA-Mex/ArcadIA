import { translate } from '@/i18n/I18nProvider';
import type { Locale, MessageKey } from '@/i18n/types';
/**
 * Error types shared by the API client and the screens that render failures.
 *
 * Deliberately free of React Native imports so it can be unit tested directly
 * (the transport in `client.ts` needs a browser).
 */

export class ApiError extends Error {
  /** X-Request-Id sent with the failed request, for matching backend logs. */
  public requestId?: string;

  constructor(
    message: string,
    public status: number,
    public body: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type NetworkErrorKind = 'timeout' | 'offline';

/**
 * The request never produced an HTTP response.
 *
 * Distinct from ApiError, which carries a real status and a server message.
 * Without this distinction screens rendered `err.message` verbatim, which is
 * how WebKit's "Load failed" ended up in front of students.
 */
export class NetworkError extends Error {
  /** X-Request-Id sent with the request. A timed-out request may still appear in backend logs. */
  public requestId?: string;

  constructor(public kind: NetworkErrorKind) {
    super(kind === 'timeout' ? 'request-timeout' : 'network-offline');
    this.name = 'NetworkError';
  }
}

const errorTranslations: Record<string, MessageKey> = {
  rubric_generation_invalid: 'rubric_generation_invalid',
  rubric_too_large: 'rubric_too_large',
  rubric_file_invalid: 'rubric_file_invalid',
  rubric_unreadable: 'rubric_unreadable',
  grade_rubric_changed:'grade_rubric_changed',
  grade_invalid_selection:'grade_invalid_selection',
  grade_invalid_guidance: 'grade_invalid_guidance',
  grade_draft_unavailable:'grade_draft_unavailable',
  rubric_interpretation_failed: 'rubricInterpretationFailed',
  rubric_plan_invalid: 'rubricPlanRequired',
  monitor_response_invalid: 'monitorResponseInvalid',
  mass_grading_request_failed: 'teacherUiMassGradingRequestFailed',
  mass_grading_match_failed: 'teacherUiMassGradingMatchingFailed',
  book_content_missing: 'errors.bookContentMissing',
  book_topic_not_in_index: 'errors.bookTopicNotInIndex',
  book_topic_content_missing: 'errors.bookTopicContentMissing',
  book_topic_off_topic: 'errors.bookTopicOffTopic',
  book_unit_content_missing: 'errors.bookUnitContentMissing',
  book_description_content_missing: 'errors.bookDescriptionContentMissing',
  quiz_questions_invalid: 'errors.quizQuestionsInvalid',
  draft_published: 'errors.draftPublished',
  draft_changed: 'errors.draftChanged',
  draft_not_found: 'errors.draftNotFound',
  draft_invalid: 'errors.draftInvalid',
  assistant_daily_limit: 'errors.assistantDailyLimit',
  lesson_changed: 'errors.lessonChanged',
  lesson_not_found: 'errors.lessonNotFound',
  lesson_invalid: 'errors.lessonInvalid',
  lesson_too_large: 'errors.lessonTooLarge',
  lesson_topic_required: 'errors.lessonTopicRequired',
  lesson_unit_invalid: 'errors.lessonUnitInvalid',
  lesson_unit_content_missing: 'errors.lessonUnitContentMissing',
  lesson_generation_failed: 'errors.lessonGenerationFailed',
  file_not_found: 'errors.fileNotFound',
  file_ids_invalid: 'errors.fileIdsInvalid',
  file_content_missing: 'errors.fileContentMissing',
  study_changed: 'errors.studyChanged',
  study_not_found: 'errors.studyNotFound',
  study_invalid: 'errors.studyInvalid',
  study_too_large: 'errors.studyTooLarge',
  study_subject_not_found: 'errors.studySubjectNotFound',
  study_section_not_found: 'errors.studySectionNotFound',
  study_topic_required: 'errors.studyTopicRequired',
  study_generation_failed: 'errors.studyGenerationFailed',
  study_attempt_invalid: 'errors.studyAttemptInvalid',
  study_attempt_unsupported: 'errors.studyAttemptUnsupported',
  study_full: 'errors.studyFull',
  rate_limited: 'errors.tooManyRequests',
};

/**
 * Classify a thrown value from `fetch`.
 *
 * An aborted request is reported as a timeout only when we were the ones who
 * aborted it; otherwise it is a cancelled request and should stay an abort.
 */
export function classifyFetchError(_err: unknown, timedOut: boolean): NetworkError {
  if (timedOut) return new NetworkError('timeout');
  return new NetworkError('offline');
}

export function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

/**
 * User-facing network copy in the selected UI language. Server messages retain their original text.
 *
 * `fallback` covers the case where a server error carried no message.
 */
export function messageForError(err: unknown, fallback: string, language?: Locale): string {
  let locale: Locale = language ?? 'es';
  if (!language) {
    try { if (window.localStorage.getItem('arcadia.lang') === 'en') locale = 'en'; } catch { /* SSR or unavailable storage: use Spanish. */ }
  }
  if (err instanceof NetworkError) {
    return err.kind === 'timeout'
      ? translate(locale, 'transport.timeout')
      : translate(locale, 'transport.offline');
  }
  if (err instanceof ApiError) {
    const body = err.body as { errorCode?: unknown; errorParams?: Record<string, string | number> } | null;
    const translation = typeof body?.errorCode === 'string' ? errorTranslations[body.errorCode] : undefined;
    if (translation) return translate(locale, translation, body?.errorParams);
    const msg = err.message || fallback;
    // Server errors get a short support code the user can quote.
    return err.status >= 500 && err.requestId ? translate(locale, 'transport.support', { message: msg, code: err.requestId.slice(0, 8) }) : msg;
  }
  if (err instanceof Error && err.message) {
    // Never surface a raw platform string ("Load failed", "Failed to fetch",
    // "Network request failed") — they are untranslated and meaningless here.
    if (/load failed|failed to fetch|network request failed/i.test(err.message)) {
      return translate(locale, 'transport.offline');
    }
    return err.message;
  }
  return fallback;
}

/** Whether retrying the same request could plausibly succeed. */
export function isRetryable(err: unknown): boolean {
  if (err instanceof NetworkError) return true;
  if (err instanceof ApiError) return err.status >= 500 || err.status === 429;
  return false;
}


export function storedGradeErrorKey(code: string): MessageKey {
  switch (code) {
    case 'grade_uncertain_ocr':
    case 'Uncertain transcription. Review the original paper before assigning a grade.': return 'grade_uncertain_ocr';
    case 'grade_claim_expired':
    case 'Final grading attempt expired. Retry grading.': return 'grade_claim_expired';
    case 'grade_rubric_changed':
    case 'Rubric changed. Regrading required.': return 'grade_rubric_changed';
    case 'grade_extraction_failed': return 'grade_extraction_failed';
    default: return 'grade_evaluation_failed';
  }
}
