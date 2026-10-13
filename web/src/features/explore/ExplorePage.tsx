import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { BookOpen } from 'lucide-react';
import { student } from '@/api';
import { useI18n } from '@/i18n';
import { EmptyState, IconBox, Muted, PageHeader, QueryState, Stack } from '@/ui';
import styles from './explore.module.css';

export function ExplorePage() {
  const { t } = useI18n();
  const books = useQuery({ queryKey: ['student', 'books'], queryFn: () => student.books() });
  return (
    <Stack>
      <PageHeader title={t('explore.title')} subtitle={t('explore.subtitle')} />
      <QueryState query={books}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title={t('explore.empty')} />
          ) : (
            <div className={styles.books}>
              {rows.map((b) => (
                <Link key={b.book_title} to={`/estudiante/explorar/libro/${encodeURIComponent(b.book_title)}`} className={styles.book}>
                  <IconBox tint="sage">
                    <BookOpen size={18} />
                  </IconBox>
                  <span className={styles.bookTitle}>{b.book_title}</span>
                  <Muted>
                    {b.subject} · {t('explore.units', { n: b.unit_count })}
                    {b.max_page ? ` · ${t('explore.pages', { n: b.max_page })}` : ''}
                  </Muted>
                </Link>
              ))}
            </div>
          )
        }
      </QueryState>
    </Stack>
  );
}
