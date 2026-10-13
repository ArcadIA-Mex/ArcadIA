import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { TocItem } from '@/api';
import { student } from '@/api';
import { useI18n } from '@/i18n';
import { BackLink, cx, EmptyState, PageHeader, QueryState, Stack } from '@/ui';
import styles from './explore.module.css';

export function BookPage() {
  const { book = '' } = useParams();
  const title = decodeURIComponent(book);
  const { t } = useI18n();
  const toc = useQuery({ queryKey: ['student', 'toc-book', title], queryFn: () => student.tocByBook(title) });

  return (
    <Stack>
      <BackLink to="/estudiante/explorar">{t('explore.back')}</BackLink>
      <PageHeader title={title} />
      <QueryState query={toc}>
        {(items) => {
          if (items.length === 0) return <EmptyState title={t('explore.tocEmpty')} />;
          const sorted = [...items].sort((a, b) => a.item_order - b.item_order);
          return (
            <ul className={styles.toc} aria-label={title}>
              {sorted.map((item: TocItem) =>
                item.depth === 0 ? (
                  <li key={item.id ?? item.unit_name} className={styles.group}>
                    {item.unit_name}
                  </li>
                ) : (
                  <li key={item.id ?? item.unit_name}>
                    <Link
                      to={`/estudiante/explorar/libro/${encodeURIComponent(title)}/unidad/${encodeURIComponent(item.id ?? item.unit_name)}?nombre=${encodeURIComponent(item.unit_name)}&materia=${encodeURIComponent(item.subject ?? '')}`}
                      className={cx(styles.unit, (item.depth ?? 1) >= 2 && styles.depth2)}
                    >
                      <span>{item.unit_name}</span>
                      {item.page_number !== null && <span className={styles.page}>{t('explore.page', { n: item.page_number })}</span>}
                    </Link>
                  </li>
                ),
              )}
            </ul>
          );
        }}
      </QueryState>
    </Stack>
  );
}
