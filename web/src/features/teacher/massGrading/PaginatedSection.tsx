import { type ReactNode, useState } from 'react';
import { useI18n } from '@/i18n';
import { Button } from '@/ui';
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
    {items.length > pageSize && <nav className={styles.pagination} aria-label={label}>
      <span aria-live="polite">{t('teacherUiMassGradingPageCount', { page: current + 1, pages, total: items.length })}</span>
      <div>
        <Button variant="secondary" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>{t('teacherUiPrevious')}</Button>
        <Button variant="secondary" size="sm" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>{t('teacherUiNext')}</Button>
      </div>
    </nav>}
  </section>;
}
