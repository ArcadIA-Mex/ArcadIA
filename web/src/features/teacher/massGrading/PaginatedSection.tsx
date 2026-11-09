import { type ReactNode, useState } from 'react';
import { useI18n } from '@/i18n';
import { Pagination } from '@/ui';
import styles from '../massGrading.module.css';

const PAGE_SIZE = 5;

export function PaginatedSection<T>({ items, label, pageSize = PAGE_SIZE, children }: {
  items: T[];
  label: string;
  /** Items per page; 5 unless the list needs more per screen. */
  pageSize?: number;
  children: (visible: T[]) => ReactNode;
}) {
  const { t } = useI18n();
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages - 1);
  return <section className={styles.paginated} aria-label={label}>
    {children(items.slice(current * pageSize, (current + 1) * pageSize))}
    {items.length > pageSize && <div className={styles.pagination}>
      <span aria-live="polite">{t('teacherUiMassGradingPageCount', { page: current + 1, pages, total: items.length })}</span>
      <Pagination page={current} pageCount={pages} onPageChange={setPage} label={label} />
    </div>}
  </section>;
}
