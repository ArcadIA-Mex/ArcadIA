import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { messageForError, teacher } from '@/api';
import type { GradeStatusResponse } from '@/api';
import { useI18n } from '@/i18n';
import { Button, FormError } from '@/ui';
import styles from './review.module.css';

const ACTIVE_POLL_MS = 5000;
const IDLE_POLL_MS = 30000;

const isWorking = (data: GradeStatusResponse | undefined) =>
  !!data && (data.matchingActive || data.submissions.some(s => s.state === 'queued' || s.state === 'grading'));

/**
 * Grading progress plus the retry and regrade actions. Which papers qualify comes from the
 * server (canRetry, canRegrade), which uses the same rules as the routes that act on them.
 */
export function RetryGrading({ assignmentId, submissionId }: { assignmentId: string; submissionId?: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [guidance, setGuidance] = useState('');
  const guidanceId = useId();

  const retry = useMutation({
    mutationFn: (regrade: boolean) => regrade && submissionId
      ? teacher.regradePaper(assignmentId, submissionId, guidance.trim())
      : teacher.retryGrading(assignmentId, submissionId),
    onSuccess: () => {
      setEditing(false);
      setGuidance('');
      void qc.invalidateQueries({ queryKey: ['teacher'] });
    },
  });
  const progress = useQuery({
    queryKey: ['teacher', 'grade-status', assignmentId],
    queryFn: () => teacher.gradeStatus(assignmentId),
    refetchInterval: query => isWorking(query.state.data) ? ACTIVE_POLL_MS : IDLE_POLL_MS,
  });

  // Refresh the submission list whenever a paper's grading status changes.
  const previous = useRef<string | undefined>(undefined);
  const snapshot = progress.data && JSON.stringify(progress.data.submissions);
  useEffect(() => {
    if (snapshot === undefined) return;
    if (previous.current !== undefined && previous.current !== snapshot) {
      void qc.invalidateQueries({ queryKey: ['teacher', 'assignment-submissions', assignmentId] });
    }
    previous.current = snapshot;
  }, [snapshot, qc, assignmentId]);

  const papers = progress.data?.submissions.filter(s => !s.released && (!submissionId || s.id === submissionId)) ?? [];
  const pending = papers.filter(s => s.state === 'queued' || s.state === 'grading' || s.state === 'failed');
  const active = pending.filter(s => s.state === 'grading').length;
  const queued = pending.filter(s => s.state === 'queued').length;
  const failed = pending.length - active - queued;
  const graded = papers.length - pending.length;
  const retryable = papers.some(s => s.canRetry);
  const canRegrade = !!submissionId && papers.some(s => s.canRegrade);
  if (!pending.length && !canRegrade && !progress.error) return null;

  return <div className={styles.retryPanel}>
    {progress.data && <span role="status">
      {t('gradingQueued')}: {queued} · {t('gradingGrading')}: {active} · {t('gradingGraded')}: {graded} · {t('gradingFailed')}: {failed}
    </span>}
    {papers.some(s => s.reviewRequired) && <FormError>{t('grade_uncertain_ocr')}</FormError>}
    {(retryable || canRegrade) && <Button
      variant="secondary"
      size="sm"
      loading={retry.isPending}
      onClick={() => canRegrade ? setEditing(true) : retry.mutate(false)}
    >
      {canRegrade ? t('gradingRegrade') : t('gradingRetry')}
    </Button>}
    {editing && canRegrade && <div className={styles.regradeGuidance}>
      <label htmlFor={guidanceId}>{t('gradingGuidanceLabel')}</label>
      <textarea
        id={guidanceId}
        rows={3}
        maxLength={2000}
        value={guidance}
        disabled={retry.isPending}
        placeholder={t('gradingGuidancePlaceholder')}
        onChange={event => setGuidance(event.target.value)}
      />
      <div>
        <Button size="sm" loading={retry.isPending} onClick={() => retry.mutate(true)}>{t('gradingStartRegrade')}</Button>
        <Button size="sm" variant="secondary" disabled={retry.isPending} onClick={() => { setEditing(false); retry.reset(); }}>{t('gradingCancel')}</Button>
      </div>
    </div>}
    {progress.error && <FormError>{messageForError(progress.error, t('errors.generic'))}</FormError>}
    {retry.error && <FormError>{messageForError(retry.error, t('errors.generic'))}</FormError>}
  </div>;
}
