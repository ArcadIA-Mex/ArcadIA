import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { ApiError, messageForError } from '@/api/errors';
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
  optionalService = false,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
  skeleton?: ReactNode;
  optionalService?: boolean;
}) {
  const { t, locale } = useI18n();
  if (query.isPending) return <>{skeleton ?? <Skeleton height={120} />}</>;
  if (query.isError) {
    if (optionalService && query.error instanceof ApiError && [404, 501].includes(query.error.status)) {
      return <ErrorState title={locale === 'es' ? 'Esta herramienta aún no está disponible' : 'This tool is not available yet'}
        text={locale === 'es' ? 'Puedes continuar trabajando con tus clases, tareas y cuestionarios.' : 'You can continue working with your classes, assignments and quizzes.'} />;
    }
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
