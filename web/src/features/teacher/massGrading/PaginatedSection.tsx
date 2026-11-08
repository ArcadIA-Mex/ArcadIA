import { type ReactNode, useState } from 'react';
import { useI18n } from '@/i18n';
import { Button } from '@/ui';
import styles from '../massGrading.module.css';

const PAGE_SIZE = 5;

export function PaginatedSection<T>({ items, label, children }: {
  items: T[];
  label: string;
  children: (visible: T[]) => ReactNode;
}) {
  const { t } = useI18n();
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  return <section className={styles.paginated} aria-label={label}>
    {children(items.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE))}
    {items.length > PAGE_SIZE && <nav className={styles.pagination} aria-label={label}>
      <span aria-live="polite">{t('teacherUiMassGradingPageCount', { page: current + 1, pages, total: items.length })}</span>
      <div>
        <Button variant="secondary" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>{t('teacherUiPrevious')}</Button>
        <Button variant="secondary" size="sm" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>{t('teacherUiNext')}</Button>
      </div>
    </nav>}
  </section>;
}
