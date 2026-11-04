import { useMutation, useQueryClient } from '@tanstack/react-query';
import { post } from '@/api/client';
import { messageForError } from '@/api';
import { useI18n } from '@/i18n';
import { Button, FormError } from '@/ui';

/** Temporary diagnostic action; only failed, unpublished file grades are requeued. */
export function RetryGrading({ assignmentId, submissionId }: { assignmentId: string; submissionId?: string }) {
  const { locale, t } = useI18n();
  const qc = useQueryClient();
  const retry = useMutation({
    mutationFn: () => post<{ queued: number }>(`/api/teacher/mass-grading/${encodeURIComponent(assignmentId)}/retry-grading`, { submissionId }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['teacher'] }); },
  });
  return <div>
    <Button variant="secondary" loading={retry.isPending} onClick={() => retry.mutate()}>{locale === 'es' ? 'Reintentar calificación fallida' : 'Retry failed grading'}</Button>
    {retry.data && <p role="status">{locale === 'es' ? 'Trabajos en cola' : 'Papers queued'}: {retry.data.queued}</p>}
    {retry.error && <FormError>{messageForError(retry.error, t('errors.generic'))}</FormError>}
  </div>;
}
