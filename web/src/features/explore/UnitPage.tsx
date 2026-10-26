import { useEffect, useState } from 'react';
import { useAuth } from '@/auth';
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { AgentName } from '@/api';
import { student } from '@/api';
import { AgentChat } from '@/features/agents/AgentChat';
import { presetsFor } from '@/features/agents/catalog';
import { useI18n } from '@/i18n';
import { Badge, cx, Skeleton } from '@/ui';
import assistantExplain from '@/assets/figma/student-subject/assistant-icon-explain.svg';
import assistantResum from '@/assets/figma/student-subject/assistant-icon-resum.svg';
import assistantHighlight from '@/assets/figma/student-subject/assistant-icon-highlight.svg';
import assistantSearch from '@/assets/figma/student-subject/assistant-icon-search.svg';
import subjectChevron from '@/assets/figma/student-subject/subject-chevron.svg';
import arrowBack from '@/assets/figma/student-subject/arrow-back.svg';
import s from '@/features/work/studentSubject.module.css';
import { BookPageReader } from './BookPageReader';
import { saveLastRead } from './lastRead';
import { bookPath, numberedToc, subjectPath, unitPath } from './paths';
import r from './reader.module.css';

const TILES: Array<{ agent: AgentName; icon: string }> = [
  { agent: 'explica', icon: assistantExplain },
  { agent: 'resumia', icon: assistantResum },
  { agent: 'destaca', icon: assistantHighlight },
  { agent: 'busca', icon: assistantSearch },
];

/** A textbook unit: unit list, the book page reader and the AI assistant scoped to the unit. */
export function UnitPage() {
  const { book = '', unitId = '' } = useParams();
  const [params] = useSearchParams();
  const { t, locale } = useI18n();
  const bookTitle = decodeURIComponent(book);
  const unitName = params.get('nombre') ?? decodeURIComponent(unitId);
  const subject = params.get('materia') || undefined;
  // A "continue reading" link reopens the page the student was on.
  const resumePage = Number(params.get('pagina')) || null;
  const { user } = useAuth();
  const [agent, setAgent] = useState<AgentName>('explica');
  const toc = useQuery({ queryKey: ['student', 'toc-book', bookTitle], queryFn: () => student.tocByBook(bookTitle) });
  const rows = toc.data ? numberedToc(toc.data).filter((row) => row.n !== null) : [];
  const current = rows.find(({ item }) => (item.id ?? item.unit_name) === decodeURIComponent(unitId) || item.unit_name === unitName);

  const startPage = resumePage ?? current?.item.page_number ?? null;
  const remember = (page: number | null) =>
    saveLastRead(user?.schoolId, user?.id, { book: bookTitle, unitId: decodeURIComponent(unitId), unitName, subject, page });
  useEffect(() => {
    if (!toc.isPending) remember(startPage);
    // Saved once per unit when its index is in; page turns are saved by the reader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toc.isPending, unitId]);

  return (
    <div className={cx(s.page, r.unitPage)}>
      <nav className={r.crumbs} aria-label={t('navigation.breadcrumb')}>
        <Link className={s.backLink} to={bookPath(bookTitle)} aria-label={locale === 'es' ? 'Volver al libro' : 'Back to the book'}><img src={arrowBack} alt="" /></Link>
        <Link className={s.breadcrumbLink} to="/estudiante/notas">{t('screens.student.subjects')}</Link>
        {subject && <><img className={s.breadcrumbChevron} src={subjectChevron} alt="" /><Link className={s.breadcrumbLink} to={subjectPath(subject)}>{subject}</Link></>}
        <img className={s.breadcrumbChevron} src={subjectChevron} alt="" />
        <Link className={s.breadcrumbLink} to={bookPath(bookTitle)}>{bookTitle}</Link>
        <img className={s.breadcrumbChevron} src={subjectChevron} alt="" />
        <span className={s.breadcrumbCurrent}>{unitName}</span>
      </nav>

      <div className={r.reader}>
        <nav className={r.unitNav} aria-label={t('screens.subjects.units')}>
          <Link to={bookPath(bookTitle)} className={r.unitNavHead}>{bookTitle}</Link>
          {toc.isPending ? (
            <Skeleton height={240} />
          ) : (
            <ol className={r.unitList}>
              {rows.map(({ item, n }) => (
                <li key={item.id ?? item.unit_name}>
                  <Link to={unitPath(bookTitle, item)} className={cx(r.unitLink, current?.item === item && r.unitLinkActive)} aria-current={current?.item === item ? 'page' : undefined}>
                    <span className={r.unitNum}>{n}</span>
                    <span>{item.unit_name}</span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </nav>

        <div className={r.readerMain}>
          <header className={r.unitHead}>
            {current && <p className={r.overline}>{t('screens.subjects.unitN', { n: current.n! })}</p>}
            <h1>{unitName}</h1>
            {current?.item.page_number != null && <p className={r.meta}>{t('screens.subjects.page', { n: current.item.page_number })}</p>}
          </header>
          {/* Wait for the index so the reader opens on this unit's first page. */}
          {!toc.isPending && <BookPageReader key={`${unitId}:${startPage ?? ''}`} book={bookTitle} startPage={startPage} onPageChange={remember} />}
        </div>

        <section className={cx(s.assistantCard, r.assistant)} aria-labelledby="unit-assistant">
          <div className={s.assistantHeader}>
            <h2 id="unit-assistant">{t('screens.subjects.assistant')}</h2>
            <Badge tone="success">{t('screens.subjects.beta')}</Badge>
          </div>
          <div className={r.tiles} role="group" aria-label={t('explore.agent')}>
            {TILES.map(({ agent: a, icon }) => (
              <button key={a} type="button" className={r.tile} aria-pressed={agent === a} onClick={() => setAgent(a)}>
                <span className={s.assistantIcon}><img src={icon} alt="" /></span>
                {t(`agents.${a}`)}
              </button>
            ))}
          </div>
          <AgentChat key={agent} agent={agent} options={{ subject, topic: unitName }} storageKey={`arcadia.chat.unit.${unitId}.${agent}`} presets={presetsFor(agent, unitName, locale)} />
        </section>
      </div>
    </div>
  );
}
