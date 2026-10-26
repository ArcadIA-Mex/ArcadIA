import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { student } from '@/api';
import { useAuth } from '@/auth';
import { AgentChat } from '@/features/agents/AgentChat';
import { presetsFor } from '@/features/agents/catalog';
import { AssistantPanel, NextWorkCard } from '@/features/work/StudentSubjectPage';
import { gradeKey, useI18n } from '@/i18n';
import { QueryState } from '@/ui';
import subjectChevron from '@/assets/figma/student-subject/subject-chevron.svg';
import arrowBack from '@/assets/figma/student-subject/arrow-back.svg';
import heroPhoto from '@/assets/figma/student-subject/hero-photo.webp';
import heroDecoration from '@/assets/figma/student-subject/hero-decoration.svg';
import s from '@/features/work/studentSubject.module.css';
import { numberedToc, subjectPath, unitPath } from './paths';
import r from './reader.module.css';

type Tab = 'content' | 'summary' | 'practice';

/** A book's unit index, with summary and practice tabs, in the student subject layout. */
export function BookPage() {
  const { book = '' } = useParams();
  const [params] = useSearchParams();
  const title = decodeURIComponent(book);
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('content');
  const toc = useQuery({ queryKey: ['student', 'toc-book', title], queryFn: () => student.tocByBook(title) });
  const subject = params.get('materia') || toc.data?.find((i) => i.subject)?.subject || '';
  const practice = t('screens.subjects.practicePresets', { topic: title }).split('|');
  const tabs: Array<{ value: Tab; label: string }> = [
    { value: 'content', label: t('screens.subjects.tabContent') },
    { value: 'summary', label: t('screens.subjects.tabSummary') },
    { value: 'practice', label: t('screens.subjects.tabPractice') },
  ];

  return (
    <div className={s.page}>
      <nav className={s.breadcrumbs} aria-label={t('navigation.breadcrumb')}>
        <Link className={s.backLink} to={subject ? subjectPath(subject) : '/estudiante/notas'} aria-label={locale === 'es' ? 'Volver' : 'Back'}><img src={arrowBack} alt="" /></Link>
        <Link className={s.breadcrumbLink} to="/estudiante/notas">{t('screens.student.subjects')}</Link>
        {subject && <><img className={s.breadcrumbChevron} src={subjectChevron} alt="" /><Link className={s.breadcrumbLink} to={subjectPath(subject)}>{subject}</Link></>}
        <img className={s.breadcrumbChevron} src={subjectChevron} alt="" />
        <span className={s.breadcrumbCurrent}>{title}</span>
      </nav>
      <section className={s.hero}>
        <img className={s.heroDecoration} src={heroDecoration} alt="" />
        <img className={s.heroPhoto} src={heroPhoto} alt="" />
        <div className={s.heroCopy}><h1 className={r.bookTitle}>{title}</h1><p>{[subject, user?.grade ? t(gradeKey(user.grade)) : ''].filter(Boolean).join(' · ')}</p></div>
      </section>
      <div className={s.layout}>
        <div className={s.mainColumn}>
          <div className={s.tabs} role="tablist" aria-label={t('screens.subjects.tabs')}>
            {tabs.map((item) => (
              <button
                key={item.value}
                type="button"
                role="tab"
                id={`book-tab-${item.value}`}
                aria-selected={tab === item.value}
                aria-controls="book-panel"
                className={`${s.tab} ${r.tabButton} ${tab === item.value ? s.activeTab : ''}`}
                onClick={() => setTab(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <section className={s.indexCard} id="book-panel" role="tabpanel" aria-labelledby={`book-tab-${tab}`}>
            {tab === 'content' ? (
              <QueryState query={toc} skeleton={<div className={s.rows}>{Array.from({ length: 6 }, (_, i) => <div className={s.rowSkeleton} key={i} />)}</div>}>
                {(items) => {
                  if (items.length === 0) return <p className={s.empty}>{t('explore.tocEmpty')}</p>;
                  const rows = numberedToc(items);
                  return (
                    <>
                      <div className={s.indexHeader}>
                        <h2>{t('screens.subjects.index')}</h2>
                        <span>{t('screens.subjects.entries', { n: rows.filter((row) => row.n).length })}</span>
                      </div>
                      <ul className={`${s.rows} ${r.list}`} aria-label={title}>
                        {rows.map(({ item, n }) =>
                          n === null ? (
                            <li key={item.id ?? item.unit_name} className={r.group}>{item.unit_name}</li>
                          ) : (
                          <li key={item.id ?? item.unit_name}>
                            <Link to={unitPath(title, { ...item, subject })} className={`${s.tocRow} ${n === 1 ? s.firstRow : ''}`} data-depth={item.depth ?? 1}>
                                <span className={s.number}>{n}</span>
                                <span className={s.rowTitle}>{item.unit_name}</span>
                                {item.page_number !== null && <span className={r.meta}>{t('explore.page', { n: item.page_number })}</span>}
                                <img className={s.tocChevron} src={subjectChevron} alt="" />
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
              <AgentChat key="summary" agent="resumia" options={{ subject: subject || undefined, topic: title }} storageKey={`arcadia.chat.book.${title}.resumia`} presets={presetsFor('resumia', title, locale)} />
            ) : (
              <AgentChat key="practice" agent="explica" options={{ subject: subject || undefined, topic: title }} storageKey={`arcadia.chat.book.${title}.practice`} presets={practice} />
            )}
          </section>
        </div>
        <aside className={s.sidebar}>
          <AssistantPanel locale={locale} subject={subject} />
          <NextWorkCard locale={locale} subject={subject} />
        </aside>
      </div>
    </div>
  );
}
