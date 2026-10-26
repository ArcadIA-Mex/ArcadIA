import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ApiError, student } from '@/api';
import { formatNumber, useI18n } from '@/i18n';
import { Button, ErrorState, Muted, Skeleton } from '@/ui';
import styles from './reader.module.css';

/**
 * The textbook page a unit starts on, as extracted text, with previous/next. The backend keeps
 * page-tagged text chunks, not the PDF, so this is text rather than the scanned page.
 * Renders nothing for books that have no page text.
 */
export function BookPageReader({ book, startPage, onPageChange }: { book: string; startPage: number | null; onPageChange?: (page: number) => void }) {
  const { t, locale } = useI18n();
  const [page, setPageState] = useState<number>(startPage ?? 0);
  const setPage = (next: number) => { setPageState(next); onPageChange?.(next); };
  const query = useQuery({
    queryKey: ['student', 'book-page', book, page],
    queryFn: () => student.bookPage(book, page),
    placeholderData: keepPreviousData,
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
  });

  if (query.isError && query.error instanceof ApiError && query.error.status === 404) return null;

  const data = query.data;
  const paragraphs = data?.text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean) ?? [];

  return (
    <section className={styles.pageReader} aria-labelledby="book-page-title" aria-busy={query.isFetching || undefined}>
      <div className={styles.pageReaderHead}>
        <h2 id="book-page-title" className={styles.panelTitle}>
          {t('screens.subjects.pageReader')}
        </h2>
        {data && (
          <div className={styles.pager}>
            <Button
              variant="secondary"
              size="sm"
              aria-label={t('screens.subjects.prevPage')}
              disabled={data.page <= data.firstPage || query.isFetching}
              onClick={() => setPage(data.page - 1)}
            >
              <ChevronLeft size={16} />
            </Button>
            <span className={styles.pagerLabel} aria-live="polite">
              {t('screens.subjects.pageOf', { page: formatNumber(data.page, locale), total: formatNumber(data.lastPage, locale) })}
            </span>
            <Button
              variant="secondary"
              size="sm"
              aria-label={t('screens.subjects.nextPage')}
              disabled={data.page >= data.lastPage || query.isFetching}
              onClick={() => setPage(data.page + 1)}
            >
              <ChevronRight size={16} />
            </Button>
          </div>
        )}
      </div>
      {query.isPending ? (
        <Skeleton height={220} />
      ) : query.isError ? (
        <ErrorState
          title={t('home.loadError')}
          action={
            <Button variant="secondary" size="sm" onClick={() => query.refetch()}>
              {t('ui.retry')}
            </Button>
          }
        />
      ) : paragraphs.length === 0 ? (
        <Muted>{t('screens.subjects.pageEmpty')}</Muted>
      ) : (
        // Scrolls on its own, so it takes focus for keyboard scrolling.
        <div className={styles.pageText} role="region" tabIndex={0} aria-label={t('screens.subjects.pageOf', { page: formatNumber(data!.page, locale), total: formatNumber(data!.lastPage, locale) })}>
          {paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      )}
      <p className={styles.pageNote}>{t('screens.subjects.pageNote')}</p>
    </section>
  );
}
