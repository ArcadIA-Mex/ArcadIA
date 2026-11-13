import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '@/i18n';
import { cx } from './cx';
import styles from './Pagination.module.css';

/** Page numbers to show: all of them up to 7, otherwise first, last and the current page's neighbours. */
function visiblePages(current: number, count: number): (number | 'gap')[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i);
  const start = Math.max(1, Math.min(current - 1, count - 4));
  const end = Math.min(count - 2, Math.max(current + 1, 3));
  const middle = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  return [0, ...(start > 1 ? ['gap' as const] : []), ...middle, ...(end < count - 2 ? ['gap' as const] : []), count - 1];
}

/**
 * The default pagination control. `page` is zero-based. Renders nothing when there is only one page.
 * For cursor-paged lists with no known total, pass the pages seen so far plus one when more exist.
 */
export function Pagination({ page, pageCount, onPageChange, label, className, disabled = false }: {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  /** Accessible name for the nav, e.g. "Assignment pages". */
  label: string;
  className?: string;
  /** Blocks every button, e.g. while the next page loads. */
  disabled?: boolean;
}) {
  const { t } = useI18n();
  if (pageCount <= 1) return null;
  const current = Math.min(Math.max(page, 0), pageCount - 1);
  return <nav className={cx(styles.pagination, className)} aria-label={label}>
    <button type="button" aria-label={t('teacherUiPrevious')} disabled={disabled || current === 0} onClick={() => onPageChange(current - 1)}><ChevronLeft size={20} aria-hidden="true" /></button>
    {visiblePages(current, pageCount).map((p, i) => p === 'gap'
      ? <span key={`gap-${i}`} className={styles.gap} aria-hidden="true">…</span>
      : <button key={p} type="button" aria-current={p === current ? 'page' : undefined} aria-label={t('gradeFlowPage', { page: p + 1 })} disabled={disabled && p !== current} onClick={() => onPageChange(p)}>{p + 1}</button>)}
    <button type="button" aria-label={t('teacherUiNext')} disabled={disabled || current === pageCount - 1} onClick={() => onPageChange(current + 1)}><ChevronRight size={20} aria-hidden="true" /></button>
  </nav>;
}
