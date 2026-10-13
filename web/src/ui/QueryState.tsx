import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { messageForError } from '@/api/errors';
import { useI18n } from '@/i18n';
import { Button } from './Button';
import { ErrorState, Skeleton } from './Surface';

/**
 * Standard loading / error / success rendering for one query:
 * skeleton while pending, a retryable error, then `children(data)`.
 */
export function QueryState<T>({
  query,
  children,
  skeleton,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
  skeleton?: ReactNode;
}) {
  const { t } = useI18n();
  if (query.isPending) return <>{skeleton ?? <Skeleton height={120} />}</>;
  if (query.isError) {
    return (
      <ErrorState
        title={t('home.loadError')}
        text={messageForError(query.error, t('errors.generic'))}
        action={
          <Button variant="secondary" size="sm" onClick={() => query.refetch()}>
            {t('ui.retry')}
          </Button>
        }
      />
    );
  }
  return <>{children(query.data)}</>;
}
