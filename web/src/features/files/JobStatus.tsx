import { useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { JobStatus as Status } from '@/api/proposed';
import { jobs } from '@/api/proposed';
import { messageForError } from '@/api';
import { useI18n } from '@/i18n';
import type { Tone } from '@/ui';
import { Badge, Button, Meter, Row, useToast } from '@/ui';
import { jobProgress, useJob } from './useJob';

const TONE: Record<Status, Tone> = { queued: 'neutral', running: 'info', succeeded: 'success', failed: 'danger' };

/** Status, progress and retry for one background job. Calls `onDone` once it finishes. */
export function JobStatus({ jobId, label, onDone }: { jobId: string; label: string; onDone?: (status: Status) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const job = useJob(jobId);
  const status = job.data?.status;

  useEffect(() => {
    if (status === 'succeeded' || status === 'failed') onDone?.(status);
    // Only react to the terminal transition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const retry = useMutation({
    mutationFn: () => jobs.retry(jobId),
    onSuccess: () => void job.refetch(),
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  if (!job.data) return null;
  const progress = jobProgress(job.data);
  return (
    <Row gap={3}>
      <Badge tone={TONE[job.data.status]}>{t(`files.job.${job.data.status}`)}</Badge>
      {progress !== null && job.data.status !== 'succeeded' && (
        <span style={{ width: 120 }}>
          <Meter value={progress} label={label} />
        </span>
      )}
      {job.data.status === 'failed' && (
        <Button variant="secondary" size="sm" onClick={() => retry.mutate()} loading={retry.isPending}>
          {t('files.retry')}
        </Button>
      )}
    </Row>
  );
}
