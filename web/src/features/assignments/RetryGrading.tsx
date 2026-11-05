import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '@/api/client';
import styles from './review.module.css';
import { messageForError } from '@/api';
import { useI18n } from '@/i18n';
import { Button, FormError } from '@/ui';

/** Temporary diagnostic action; only failed, unpublished file grades are requeued. */
export function RetryGrading({ assignmentId, submissionId }: { assignmentId: string; submissionId?: string }) {
  const { locale, t } = useI18n();
  const qc = useQueryClient();
  const retry = useMutation({
    mutationFn: (regrade: boolean) => post<{ queued: number }>(`/api/teacher/mass-grading/${encodeURIComponent(assignmentId)}/${regrade ? `papers/${encodeURIComponent(submissionId!)}/regrade` : 'retry-grading'}`, { submissionId }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['teacher'] }); },
  });
  const progress = useQuery({
    queryKey: ['teacher', 'grade-status', assignmentId],
    queryFn: () => get<{matchingActive:boolean; submissions: Array<{id:string; released:number; status:string; active:number; grading_attempts:number; has_draft:number; graded_at:number | null}>}>(`/api/teacher/mass-grading/${encodeURIComponent(assignmentId)}/grade-status`),
    refetchInterval: query => query.state.data?.matchingActive || query.state.data?.submissions.some(s =>
      !s.released && s.status === 'pending' && (s.active || (s.grading_attempts ?? 0) < 3)) ? 5000 : false,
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
  const pending = papers.filter(s => s.status === 'pending');
  const active = pending.filter(s => s.active).length;
  const queued = pending.filter(s => !s.active && (s.grading_attempts ?? 0) < 3).length;
  const failed = pending.length - active - queued;
  const es = locale === 'es';
  const canRegrade = !!submissionId && papers.some(s => s.status === 'graded' && s.has_draft);
  if (!pending.length && !canRegrade && !progress.error) return null;
  return <div className={styles.retryPanel}>
    {progress.data && <span role="status">{es ? 'En cola' : 'Queued'}: {queued} · {es ? 'Calificando' : 'Grading'}: {active} · {es ? 'Evaluados' : 'Graded'}: {papers.length - pending.length} · {es ? 'Fallidos' : 'Failed'}: {failed}</span>}
    <Button variant="secondary" size="sm" disabled={!failed && !canRegrade} loading={retry.isPending} onClick={() => retry.mutate(canRegrade)}>{canRegrade ? (es ? 'Volver a calificar' : 'Request regrade') : es ? 'Reintentar calificación fallida' : 'Retry failed grading'}</Button>
    {progress.error && <FormError>{messageForError(progress.error, t('errors.generic'))}</FormError>}
    {retry.error && <FormError>{messageForError(retry.error, t('errors.generic'))}</FormError>}
  </div>;
}
