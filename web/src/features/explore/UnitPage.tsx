import { useEffect, useMemo, useState } from 'react';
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
  const [unitPage, setUnitPage] = useState(1);
  const [unitPageDraft, setUnitPageDraft] = useState('1');
  const toc = useQuery({ queryKey: ['student', 'toc-book', bookTitle], queryFn: () => student.tocByBook(bookTitle) });
  const rows = toc.data ? numberedToc(toc.data).filter((row) => row.n !== null) : [];
  const unitsPerPage = 8;
  const unitPageCount = Math.max(1, Math.ceil(rows.length / unitsPerPage));
  const currentUnitPage = Math.min(unitPage, unitPageCount);
  const visibleUnits = rows.slice((currentUnitPage - 1) * unitsPerPage, currentUnitPage * unitsPerPage);
  const unitPageNumbers = useMemo(() => {
    const start = Math.max(1, Math.min(currentUnitPage - 2, unitPageCount - 4));
    return Array.from({ length: Math.min(5, unitPageCount) }, (_, index) => start + index);
  }, [currentUnitPage, unitPageCount]);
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
        <Link className={s.backLink} to={bookPath(bookTitle, subject)} aria-label={locale === 'es' ? 'Volver al libro' : 'Back to the book'}><img src={arrowBack} alt="" /></Link>
        <Link className={s.breadcrumbLink} to="/estudiante/notas">{t('screens.student.subjects')}</Link>
        {subject && <><img className={s.breadcrumbChevron} src={subjectChevron} alt="" /><Link className={s.breadcrumbLink} to={subjectPath(subject)}>{subject}</Link></>}
        <img className={s.breadcrumbChevron} src={subjectChevron} alt="" />
        <Link className={s.breadcrumbLink} to={bookPath(bookTitle, subject)}>{bookTitle}</Link>
        <img className={s.breadcrumbChevron} src={subjectChevron} alt="" />
        <span className={s.breadcrumbCurrent}>{unitName}</span>
      </nav>

      <div className={r.reader}>
        <nav className={r.unitNav} aria-label={t('screens.subjects.units')}>
          <Link to={bookPath(bookTitle, subject)} className={r.unitNavHead}>{bookTitle}</Link>
          {toc.isPending ? (
            <Skeleton height={240} />
          ) : (
            <ol className={r.unitList}>
              {visibleUnits.map(({ item, n }) => (
                <li key={item.id ?? item.unit_name}>
                  <Link to={unitPath(bookTitle, { ...item, subject })} className={cx(r.unitLink, current?.item === item && r.unitLinkActive)} aria-current={current?.item === item ? 'page' : undefined}>
                    <span className={r.unitNum}>{n}</span>
                    <span>{item.unit_name}</span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
          {!toc.isPending && rows.length > unitsPerPage && <nav className={r.unitPagination} aria-label={locale === 'es' ? 'Paginación de unidades' : 'Unit pagination'}>
            <div className={r.unitPageNumbers}>{unitPageNumbers.map(number => <button key={number} type="button" aria-current={number === currentUnitPage ? 'page' : undefined} onClick={() => { setUnitPage(number); setUnitPageDraft(String(number)); }}>{number}</button>)}</div>
            <form className={r.unitGoToPage} onSubmit={event => { event.preventDefault(); const target = Number(unitPageDraft); if (Number.isInteger(target)) { const bounded = Math.min(unitPageCount, Math.max(1, target)); setUnitPage(bounded); setUnitPageDraft(String(bounded)); } }}>
              <label htmlFor="reader-unit-page">{locale === 'es' ? 'Ir a' : 'Go to'}</label>
              <input id="reader-unit-page" type="number" min="1" max={unitPageCount} value={unitPageDraft} onChange={event => setUnitPageDraft(event.target.value)} />
              <span>{locale === 'es' ? `de ${unitPageCount}` : `of ${unitPageCount}`}</span>
              <button type="submit">{locale === 'es' ? 'Ir' : 'Go'}</button>
            </form>
          </nav>}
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
                <span className={cx(s.assistantIcon, r.tileIcon)}><img src={icon} alt="" /></span>
                {t(`agents.${a}`)}
              </button>
            ))}
          </div>
          <AgentChat key={agent} agent={agent} subject={subject || undefined} sectionId={current?.item.id || undefined} storageKey={`arcadia.chat.unit.${unitId}.${agent}`} presets={presetsFor(agent, unitName, locale)} />
        </section>
      </div>
    </div>
  );
}
