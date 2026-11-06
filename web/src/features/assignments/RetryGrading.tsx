import { useEffect, useRef, useState, useId } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '@/api/client';
import styles from './review.module.css';
import { messageForError } from '@/api';
import { useI18n } from '@/i18n';
import { Button, FormError } from '@/ui';

/** Temporary diagnostic action; only failed, unpublished file grades are requeued. */
export function RetryGrading({ assignmentId, submissionId }: { assignmentId: string; submissionId?: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [guidance, setGuidance] = useState('');
  const guidanceId = useId();
  const retry = useMutation({
    mutationFn: (regrade: boolean) => post<{ queued: number }>(`/api/teacher/mass-grading/${encodeURIComponent(assignmentId)}/${regrade ? `papers/${encodeURIComponent(submissionId!)}/regrade` : 'retry-grading'}`, { submissionId, ...(regrade ? { guidance: guidance.trim() } : {}) }),
    onSuccess: () => { setEditing(false); setGuidance(''); void qc.invalidateQueries({ queryKey: ['teacher'] }); },
  });
  const progress = useQuery({
    queryKey: ['teacher', 'grade-status', assignmentId],
    queryFn: () => get<{matchingActive:boolean; submissions: Array<{id:string; released:number; status:string; state:string; canRegrade:boolean; canRetry?:boolean; reviewRequired?:boolean; graded_at:number | null}>}>(`/api/teacher/mass-grading/${encodeURIComponent(assignmentId)}/grade-status`),
    refetchInterval: query => query.state.data?.matchingActive || query.state.data?.submissions.some(s =>
      s.state === 'queued' || s.state === 'grading') ? 5000 : 30000,
  });
  const previous = useRef<string | undefined>(undefined);
  const snapshot = progress.data && JSON.stringify(progress.data.submissions);
  useEffect(() => {
    if (snapshot === undefined) return;
    if (previous.current !== undefined && previous.current !== snapshot) {
      void qc.invalidateQueries({queryKey:['teacher','assignment-submissions',assignmentId]});
    }
    previous.current = snapshot;
  }, [snapshot, qc, assignmentId]);
  const papers = progress.data?.submissions.filter(s => !s.released && (!submissionId || s.id === submissionId)) ?? [];
  const pending = papers.filter(s => ['queued','grading','failed'].includes(s.state));
  const active = pending.filter(s => s.state === 'grading').length;
  const queued = pending.filter(s => s.state === 'queued').length;
  const failed = pending.length - active - queued;
  const retryable = papers.some(s => s.canRetry ?? (s.state === 'failed' && !s.reviewRequired));
  const canRegrade = !!submissionId && papers.some(s => s.canRegrade);
  if (!pending.length && !canRegrade && !progress.error) return null;
  return <div className={styles.retryPanel}>
    {progress.data && <span role="status">{t('gradingQueued')}: {queued} · {t('gradingGrading')}: {active} · {t('gradingGraded')}: {papers.length - pending.length} · {t('gradingFailed')}: {failed}</span>}
    {papers.some(s => s.reviewRequired) && <FormError>{t('grade_uncertain_ocr')}</FormError>}
    {(retryable || canRegrade) && <Button variant="secondary" size="sm" disabled={!retryable && !canRegrade} loading={retry.isPending} onClick={() => canRegrade ? setEditing(true) : retry.mutate(false)}>{canRegrade ? (t('gradingRegrade')) : t('gradingRetry')}</Button>}
    {editing && canRegrade && <div className={styles.regradeGuidance}>
      <label htmlFor={guidanceId}>{t('gradingGuidanceLabel')}</label>
      <textarea id={guidanceId} rows={3} maxLength={2000} value={guidance} disabled={retry.isPending} placeholder={t('gradingGuidancePlaceholder')} onChange={event => setGuidance(event.target.value)} />
      <div>
        <Button size="sm" loading={retry.isPending} onClick={() => retry.mutate(true)}>{t('gradingStartRegrade')}</Button>
        <Button size="sm" variant="secondary" disabled={retry.isPending} onClick={() => { setEditing(false); retry.reset(); }}>{t('gradingCancel')}</Button>
      </div>
    </div>}
    {progress.error && <FormError>{messageForError(progress.error, t('errors.generic'))}</FormError>}
    {retry.error && <FormError>{messageForError(retry.error, t('errors.generic'))}</FormError>}
  </div>;
}
