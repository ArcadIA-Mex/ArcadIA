import { useQuery } from '@tanstack/react-query';
import type { Job } from '@/api/proposed';
import { jobs } from '@/api/proposed';

const isTerminal = (job?: Job) => job?.status === 'succeeded' || job?.status === 'failed';

/**
 * Poll a background job until it finishes. Backs off from 1s to 5s so a long
 * ingestion does not hammer the API; stops polling once succeeded or failed.
 */
export function useJob<R = Record<string, unknown>>(jobId: string | null | undefined) {
  return useQuery({
    queryKey: ['job', jobId],
    queryFn: () => jobs.get<R>(jobId!),
    enabled: !!jobId,
    refetchInterval: (query) => {
      const job = query.state.data as Job | undefined;
      if (isTerminal(job)) return false;
      const polls = query.state.dataUpdateCount;
      return Math.min(5000, 1000 + polls * 500);
    },
  });
}

export function jobProgress(job: Job | undefined): number | null {
  if (!job || !job.progress_total) return null;
  return Math.min(1, job.progress_current / job.progress_total);
}
