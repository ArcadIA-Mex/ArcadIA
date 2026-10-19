import type { ReactNode } from 'react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Lightbulb, ListChecks, Search, Sparkles } from 'lucide-react';
import type { AgentName } from '@/api';
import { student } from '@/api';
import { AgentChat } from '@/features/agents/AgentChat';
import { presetsFor } from '@/features/agents/catalog';
import { useI18n } from '@/i18n';
import { Badge, Breadcrumbs, cx, Skeleton } from '@/ui';
import { numberedToc, unitPath } from './BookPage';
import { BookPageReader } from './BookPageReader';
import { bookPath, SUBJECT_PHOTO, subjectPath } from './subjects';
import styles from './explore.module.css';

const TILES: Array<{ agent: AgentName; icon: ReactNode }> = [
  { agent: 'explica', icon: <Lightbulb size={22} /> },
  { agent: 'resumia', icon: <Sparkles size={22} /> },
  { agent: 'destaca', icon: <ListChecks size={22} /> },
  { agent: 'busca', icon: <Search size={22} /> },
];

/** A textbook unit with the AI assistant scoped to it (Figma 466:2170). */
export function UnitPage() {
  const { book = '', unitId = '' } = useParams();
  const [params] = useSearchParams();
  const { t, locale } = useI18n();
  const bookTitle = decodeURIComponent(book);
  const unitName = params.get('nombre') ?? decodeURIComponent(unitId);
  const subject = params.get('materia') || undefined;
  const [agent, setAgent] = useState<AgentName>('explica');
  const toc = useQuery({ queryKey: ['student', 'toc-book', bookTitle], queryFn: () => student.tocByBook(bookTitle) });
  const rows = toc.data ? numberedToc(toc.data).filter((r) => r.n !== null) : [];
  const current = rows.find(({ item }) => (item.id ?? item.unit_name) === decodeURIComponent(unitId) || item.unit_name === unitName);

  return (
    <div className={styles.unitPage}>
      <Breadcrumbs
        label={t('navigation.breadcrumb')}
        items={[
          { label: t('screens.student.subjects'), to: '/estudiante/explorar' },
          ...(subject ? [{ label: subject, to: subjectPath(subject) }] : []),
          { label: bookTitle, to: bookPath(bookTitle) },
          { label: unitName },
        ]}
      />
      <div className={styles.reader}>
        <nav className={styles.unitNav} aria-label={t('screens.subjects.units')}>
          <Link to={bookPath(bookTitle)} className={styles.unitNavHead}>
            <img src={SUBJECT_PHOTO} alt="" />
            <span>{bookTitle}</span>
          </Link>
          {toc.isPending ? (
            <Skeleton height={240} />
          ) : (
            <ol className={styles.unitList}>
              {rows.map(({ item, n }) => (
                <li key={item.id ?? item.unit_name}>
                  <Link
                    to={unitPath(bookTitle, item)}
                    className={cx(styles.unitLink, current?.item === item && styles.unitLinkActive)}
                    aria-current={current?.item === item ? 'page' : undefined}
                  >
                    <span className={styles.unitNum}>{n}</span>
                    <span>{item.unit_name}</span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </nav>

        <div className={styles.readerMain}>
          <header className={styles.unitHead}>
            {current && <p className={styles.unitOverline}>{t('screens.subjects.unitN', { n: current.n! })}</p>}
            <h1 className={styles.unitTitle}>{unitName}</h1>
            {current?.item.page_number != null && <p className={styles.meta}>{t('screens.subjects.page', { n: current.item.page_number })}</p>}
          </header>
          {/* Wait for the index so the reader opens on this unit's first page. */}
          {!toc.isPending && (
            <BookPageReader key={`${unitId}:${current?.item.page_number ?? ''}`} book={bookTitle} startPage={current?.item.page_number ?? null} />
          )}
        </div>

        <section className={styles.assistant} aria-labelledby="unit-assistant">
            <div className={styles.assistantHead}>
              <h2 id="unit-assistant" className={styles.panelTitle}>
                {t('screens.subjects.assistant')}
              </h2>
              <Badge tone="success">{t('screens.subjects.beta')}</Badge>
            </div>
            <div className={styles.tiles} role="group" aria-label={t('explore.agent')}>
              {TILES.map(({ agent: a, icon }) => (
                <button key={a} type="button" className={styles.tile} aria-pressed={agent === a} onClick={() => setAgent(a)}>
                  <span className={styles.tileIcon} aria-hidden>
                    {icon}
                  </span>
                  {t(`agents.${a}`)}
                </button>
              ))}
            </div>
            <AgentChat
              key={agent}
              agent={agent}
              options={{ subject, topic: unitName }}
              storageKey={`arcadia.chat.unit.${unitId}.${agent}`}
              presets={presetsFor(agent, unitName, locale)}
            />
        </section>
      </div>
    </div>
  );
}
