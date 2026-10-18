import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { student } from '@/api';
import { useAuth } from '@/auth';
import { AssistantCard, ExplorePromo, NextTasksCard } from '@/features/home/StudentSide';
import { gradeKey, useI18n } from '@/i18n';
import { Breadcrumbs, EmptyState, HeroBand, PageColumns, PhotoArt, QueryState, SectionHead } from '@/ui';
import { BOOK_PHOTOS, bookPath, SUBJECT_PHOTO } from './subjects';
import styles from './explore.module.css';

/** One subject and its books (Figma 388:1536). */
export function SubjectPage() {
  const { subject = '' } = useParams();
  const name = decodeURIComponent(subject);
  const { t } = useI18n();
  const { user } = useAuth();
  const books = useQuery({ queryKey: ['student', 'books'], queryFn: () => student.books() });

  return (
    <>
      <HeroBand
        tone="pink"
        sparkle
        title={name}
        subtitle={user?.grade ? t(gradeKey(user.grade)) : undefined}
        above={<Breadcrumbs label={t('navigation.breadcrumb')} items={[{ label: t('screens.student.subjects'), to: '/estudiante/explorar' }, { label: name }]} />}
        art={<PhotoArt src={SUBJECT_PHOTO} />}
        overlap={40}
      />
      <PageColumns
        main={
          <section className={styles.section} aria-labelledby="subject-books">
            <SectionHead id="subject-books" title={t('screens.subjects.books')} />
            <QueryState query={books}>
              {(rows) => {
                const list = rows.filter((b) => b.subject === name);
                if (list.length === 0) return <EmptyState title={t('screens.subjects.booksEmpty')} />;
                return (
                  <ul className={styles.bookList}>
                    {list.map((b, i) => (
                      <li key={b.book_title}>
                        <Link to={bookPath(b.book_title)} className={styles.bookRow}>
                          <img src={BOOK_PHOTOS[i % BOOK_PHOTOS.length]} alt="" className={styles.bookThumb} />
                          <span className={styles.bookText}>
                            <span className={styles.bookTitle}>{b.book_title}</span>
                            <span className={styles.meta}>
                              {t('screens.subjects.bookMeta', { units: b.unit_count })}
                              {b.max_page ? ` · ${t('explore.pages', { n: b.max_page })}` : ''}
                            </span>
                          </span>
                          <ChevronRight size={28} className={styles.chevron} aria-hidden />
                        </Link>
                      </li>
                    ))}
                  </ul>
                );
              }}
            </QueryState>
          </section>
        }
        side={
          <>
            <AssistantCard />
            <NextTasksCard limit={2} />
            <ExplorePromo />
          </>
        }
      />
    </>
  );
}
