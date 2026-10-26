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
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const setPage = (next: number) => { setPageState(next); onPageChange?.(next); };
  const query = useQuery({
    queryKey: ['student', 'book-page', book, page],
    queryFn: () => student.bookPage(book, page),
    placeholderData: keepPreviousData,
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
  });

  const data = query.data;
  const pageNumbers = data ? (() => {
    const start = Math.max(data.firstPage, Math.min(data.page - 2, data.lastPage - 4));
    return Array.from({ length: Math.min(5, data.lastPage - data.firstPage + 1) }, (_, index) => start + index);
  })() : [];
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
              onClick={() => { setPage(data.page - 1); setPageDraft(null); }}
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
              onClick={() => { setPage(data.page + 1); setPageDraft(null); }}
            >
              <ChevronRight size={16} />
            </Button>
          </div>
        )}
      </div>
      {data && data.lastPage > data.firstPage && <nav className={styles.readerPagination} aria-label={locale === 'es' ? 'Paginación del libro' : 'Book pagination'}>
        <div className={styles.readerPageNumbers}>
          {pageNumbers.map(number => <button key={number} type="button" aria-current={number === data.page ? 'page' : undefined} disabled={query.isFetching} onClick={() => { setPage(number); setPageDraft(null); }}>{formatNumber(number, locale)}</button>)}
        </div>
        <form className={styles.readerGoToPage} onSubmit={event => { event.preventDefault(); const target = Number(pageDraft ?? data.page); if (Number.isInteger(target)) { const bounded = Math.min(data.lastPage, Math.max(data.firstPage, target)); setPage(bounded); setPageDraft(null); } }}>
          <label htmlFor="book-reader-page">{locale === 'es' ? 'Ir a la página' : 'Go to page'}</label>
          <input id="book-reader-page" type="number" min={data.firstPage} max={data.lastPage} value={pageDraft ?? String(data.page)} onChange={event => setPageDraft(event.target.value)} />
          <button type="submit" disabled={query.isFetching}>{locale === 'es' ? 'Ir' : 'Go'}</button>
        </form>
      </nav>}
      {query.isPending ? (
        <Skeleton height={220} />
      ) : query.isError && !(query.error instanceof ApiError && query.error.status === 404) ? (
        <ErrorState
          title={t('home.loadError')}
          action={
            <Button variant="secondary" size="sm" onClick={() => query.refetch()}>
              {t('ui.retry')}
            </Button>
          }
        />
      ) : paragraphs.length === 0 ? (
        <Muted>{query.isError ? t('screens.subjects.pageUnavailable') : t('screens.subjects.pageEmpty')}</Muted>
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
