import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import type { TocItem } from '@/api';
import { student } from '@/api';
import { useAuth } from '@/auth';
import { AgentChat } from '@/features/agents/AgentChat';
import { presetsFor } from '@/features/agents/catalog';
import { AssistantCard, ExplorePromo, NextTasksCard } from '@/features/home/StudentSide';
import { gradeKey, useI18n } from '@/i18n';
import { Breadcrumbs, EmptyState, HeroBand, PageColumns, PhotoArt, QueryState, Tabs } from '@/ui';
import { SUBJECT_PHOTO, subjectPath } from './subjects';
import styles from './explore.module.css';

type Tab = 'content' | 'summary' | 'practice';

export const unitPath = (book: string, item: TocItem) =>
  `/estudiante/explorar/libro/${encodeURIComponent(book)}/unidad/${encodeURIComponent(item.id ?? item.unit_name)}?nombre=${encodeURIComponent(item.unit_name)}&materia=${encodeURIComponent(item.subject ?? '')}`;

/** Units of one book, numbered (depth 0 discipline rows are group labels). */
export function numberedToc(items: TocItem[]) {
  let n = 0;
  return [...items]
    .sort((a, b) => a.item_order - b.item_order)
    .map((item) => ({ item, n: item.depth === 0 ? null : ++n }));
}

/** A book's unit index, with summary and practice tabs (Figma 358:1451). */
export function BookPage() {
  const { book = '' } = useParams();
  const title = decodeURIComponent(book);
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('content');
  const toc = useQuery({ queryKey: ['student', 'toc-book', title], queryFn: () => student.tocByBook(title) });
  const subject = toc.data?.find((i) => i.subject)?.subject ?? '';

  const practice = t('screens.subjects.practicePresets', { topic: title }).split('|');

  return (
    <>
      <HeroBand
        tone="pink"
        sparkle
        title={title}
        subtitle={[subject, user?.grade ? t(gradeKey(user.grade)) : ''].filter(Boolean).join(' · ')}
        above={
          <Breadcrumbs
            label={t('navigation.breadcrumb')}
            items={[
              { label: t('screens.student.subjects'), to: '/estudiante/explorar' },
              ...(subject ? [{ label: subject, to: subjectPath(subject) }] : []),
              { label: title },
            ]}
          />
        }
        art={<PhotoArt src={SUBJECT_PHOTO} />}
        overlap={60}
      />
      <PageColumns
        main={
          <>
            <div className={styles.tabBar}>
              <Tabs
                label={t('screens.subjects.tabs')}
                value={tab}
                onChange={setTab}
                tabs={[
                  { value: 'content', label: t('screens.subjects.tabContent') },
                  { value: 'summary', label: t('screens.subjects.tabSummary') },
                  { value: 'practice', label: t('screens.subjects.tabPractice') },
                ]}
              />
            </div>
            <section className={styles.panel} role="tabpanel">
              {tab === 'content' ? (
                <QueryState query={toc}>
                  {(items) => {
                    if (items.length === 0) return <EmptyState title={t('explore.tocEmpty')} />;
                    const rows = numberedToc(items);
                    return (
                      <>
                        <div className={styles.panelHead}>
                          <h2 className={styles.panelTitle}>{t('screens.subjects.index')}</h2>
                          <span className={styles.meta}>{t('screens.subjects.entries', { n: rows.filter((r) => r.n).length })}</span>
                        </div>
                        <ul className={styles.index} aria-label={title}>
                          {rows.map(({ item, n }) =>
                            n === null ? (
                              <li key={item.id ?? item.unit_name} className={styles.group}>
                                {item.unit_name}
                              </li>
                            ) : (
                              <li key={item.id ?? item.unit_name}>
                                <Link to={unitPath(title, item)} className={styles.indexRow} data-depth={item.depth ?? 1}>
                                  <span className={styles.indexNum}>{n}</span>
                                  <span className={styles.indexText}>{item.unit_name}</span>
                                  {item.page_number !== null && <span className={styles.meta}>{t('explore.page', { n: item.page_number })}</span>}
                                  <ChevronRight size={18} className={styles.chevron} aria-hidden />
                                </Link>
                              </li>
                            ),
                          )}
                        </ul>
                      </>
                    );
                  }}
                </QueryState>
              ) : tab === 'summary' ? (
                <AgentChat
                  key="summary"
                  agent="resumia"
                  options={{ subject: subject || undefined, topic: title }}
                  storageKey={`arcadia.chat.book.${title}.resumia`}
                  presets={presetsFor('resumia', title, locale)}
                />
              ) : (
                <AgentChat
                  key="practice"
                  agent="explica"
                  options={{ subject: subject || undefined, topic: title }}
                  storageKey={`arcadia.chat.book.${title}.practice`}
                  presets={practice}
                />
              )}
            </section>
          </>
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
