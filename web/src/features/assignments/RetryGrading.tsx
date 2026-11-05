import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { post } from '@/api/client';
import styles from './review.module.css';
import { teacher, messageForError } from '@/api';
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
    queryKey: ['teacher', 'assignment-submissions', assignmentId],
    queryFn: () => teacher.assignmentSubmissions(assignmentId),
    refetchInterval: query => query.state.data?.submissions.some(s =>
      !s.released && s.status === 'pending' && (s.grading_token || (s.grading_attempts ?? 0) < 3)) ? 5000 : false,
  });
  const papers = progress.data?.submissions.filter(s => !s.released && (!submissionId || s.id === submissionId)) ?? [];
  const pending = papers.filter(s => s.status === 'pending');
  const active = pending.filter(s => s.grading_token).length;
  const queued = pending.filter(s => !s.grading_token && (s.grading_attempts ?? 0) < 3).length;
  const failed = pending.length - active - queued;
  const es = locale === 'es';
  const canRegrade = !!submissionId && papers.some(s => s.status === 'graded' && s.ai_score != null);
  if (!pending.length && !canRegrade && !progress.error) return null;
  return <div className={styles.retryPanel}>
    {progress.data && <span role="status">{es ? 'En cola' : 'Queued'}: {queued} · {es ? 'Calificando' : 'Grading'}: {active} · {es ? 'Evaluados' : 'Graded'}: {papers.length - pending.length} · {es ? 'Fallidos' : 'Failed'}: {failed}</span>}
    <Button variant="secondary" size="sm" disabled={!failed && !canRegrade} loading={retry.isPending} onClick={() => retry.mutate(canRegrade)}>{canRegrade ? (es ? 'Volver a calificar' : 'Request regrade') : es ? 'Reintentar calificación fallida' : 'Retry failed grading'}</Button>
    {progress.error && <FormError>{messageForError(progress.error, t('errors.generic'))}</FormError>}
    {retry.error && <FormError>{messageForError(retry.error, t('errors.generic'))}</FormError>}
  </div>;
}
