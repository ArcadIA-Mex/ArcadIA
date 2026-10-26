import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { student } from '@/api';
import type { StudentWorkAssignment, StudentWorkQuiz, TocItem } from '@/api';
import { useAuth } from '@/auth';
import { formatDate, gradeKey, useI18n } from '@/i18n';
import { QueryState } from '@/ui';
import { unitPath } from '@/features/explore/paths';
import assistantExplain from '@/assets/figma/student-subject/assistant-icon-explain.svg';
import assistantResum from '@/assets/figma/student-subject/assistant-icon-resum.svg';
import assistantHighlight from '@/assets/figma/student-subject/assistant-icon-highlight.svg';
import assistantSearch from '@/assets/figma/student-subject/assistant-icon-search.svg';
import subjectChevron from '@/assets/figma/student-subject/subject-chevron.svg';
import arrowRight from '@/assets/figma/student-subject/arrow-right.svg';
import arrowBack from '@/assets/figma/student-subject/arrow-back.svg';
import heroPhoto from '@/assets/figma/student-subject/hero-photo.webp';
import heroDecoration from '@/assets/figma/student-subject/hero-decoration.svg';
import calloutDecoration from '@/assets/figma/student-subject/callout-decoration.svg';
import calloutMask from '@/assets/figma/student-subject/callout-mask.svg';
import taskIcon from '@/assets/figma/student-subject/task-icon.svg';
import s from './studentSubject.module.css';

type WorkItem = (StudentWorkAssignment & { kind: 'assignment' }) | (StudentWorkQuiz & { kind: 'quiz' });

export function StudentSubjectPage() {
  const { subject: encodedSubject } = useParams();
  const { user } = useAuth();
  const { locale, t } = useI18n();
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [pageDraft, setPageDraft] = useState('1');
  const subject = decodeURIComponent(encodedSubject ?? '');
  const toc = useQuery({ queryKey: ['student', 'toc-class', subject], queryFn: () => student.tocByClass(subject), enabled: Boolean(subject) });
  const entries = useMemo(() => (toc.data ?? []).slice().sort((a, b) => a.item_order - b.item_order), [toc.data]);
  const pageCount = Math.max(1, Math.ceil(entries.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleEntries = entries.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const pageNumbers = useMemo(() => {
    const start = Math.max(1, Math.min(currentPage - 2, pageCount - 4));
    return Array.from({ length: Math.min(5, pageCount) }, (_, index) => start + index);
  }, [currentPage, pageCount]);
  useEffect(() => { if (page !== currentPage) { setPage(currentPage); setPageDraft(String(currentPage)); } }, [currentPage, page]);
  const subtitle = user?.grade ? t(gradeKey(user.grade)) : (locale === 'es' ? 'Tu curso' : 'Your course');
  return <div className={s.page}>
    <nav className={s.breadcrumbs} aria-label={locale === 'es' ? 'Ruta de navegación' : 'Breadcrumb'}>
      <Link className={s.backLink} to="/estudiante/notas" aria-label={locale === 'es' ? 'Volver a mis materias' : 'Back to my subjects'}><img src={arrowBack} alt="" /></Link>
      <Link className={s.breadcrumbLink} to="/estudiante/notas">{locale === 'es' ? 'Mis Materias' : 'My subjects'}</Link>
      <img className={s.breadcrumbChevron} src={subjectChevron} alt="" />
      <span className={s.breadcrumbCurrent}>{subject}</span>
    </nav>
    <section className={s.hero}>
      <img className={s.heroDecoration} src={heroDecoration} alt="" />
      <img className={s.heroPhoto} src={heroPhoto} alt="" />
      <div className={s.heroCopy}><h1>{subject}</h1><p>{subtitle}</p></div>
    </section>
    <div className={s.layout}>
      <div className={s.mainColumn}>
        <nav className={s.tabs} aria-label={locale === 'es' ? 'Secciones de materia' : 'Subject sections'}>
          <Link className={`${s.tab} ${s.activeTab}`} to={`/estudiante/materias/${encodeURIComponent(subject)}`}>{locale === 'es' ? 'Contenido' : 'Content'}</Link>
          <Link className={s.tab} to={`/estudiante/materias/${encodeURIComponent(subject)}?tab=summary`}>{locale === 'es' ? 'Resumen' : 'Summary'}</Link>
          <Link className={s.tab} to={`/estudiante/trabajo?subject=${encodeURIComponent(subject)}`}>{locale === 'es' ? 'Ejercicios' : 'Exercises'}</Link>
        </nav>
        <section className={s.indexCard} aria-labelledby="subject-index">
          <div className={s.indexHeader}><h2 id="subject-index">{locale === 'es' ? 'Índice de la unidad' : 'Unit index'}</h2><span>{entries.length} {locale === 'es' ? 'entradas' : 'entries'}</span></div>
          <QueryState query={toc} skeleton={<div className={s.rows}>{Array.from({ length: 6 }, (_, i) => <div className={s.rowSkeleton} key={i} />)}</div>}>
            {() => entries.length === 0 ? <p className={s.empty}>{locale === 'es' ? 'No hay contenido disponible para esta materia.' : 'No content is available for this subject yet.'}</p> : <>
              <div className={s.rows}>{visibleEntries.map((item, index) => <TocRow key={`${item.id ?? item.unit_name}-${index}`} item={item} number={(currentPage - 1) * pageSize + index + 1} subject={subject} />)}</div>
              <nav className={s.pagination} aria-label={locale === 'es' ? 'Paginación del índice' : 'Unit index pagination'}>
                <label className={s.pageSize}>{locale === 'es' ? 'Mostrar' : 'Show'}
                  <select value={pageSize} onChange={event => { const size = Number(event.target.value); setPageSize(size); setPage(1); setPageDraft('1'); }} aria-label={locale === 'es' ? 'Entradas por página' : 'Entries per page'}>
                    {[10, 20, 50, 100].map(size => <option key={size} value={size}>{size}</option>)}
                  </select>
                  {locale === 'es' ? 'por página' : 'per page'}
                </label>
                <div className={s.pageNumbers}>
                  {pageNumbers.map(number=><button type="button" key={number} aria-current={number===currentPage?'page':undefined} onClick={()=>{setPage(number);setPageDraft(String(number));}}>{number}</button>)}
                </div>
                <form className={s.goToPage} onSubmit={event=>{event.preventDefault();const target=Number(pageDraft);if(Number.isInteger(target)) {const bounded=Math.min(pageCount,Math.max(1,target));setPage(bounded);setPageDraft(String(bounded));}}}>
                  <label htmlFor="unit-index-page">{locale === 'es' ? 'Ir a' : 'Go to'}</label>
                  <input id="unit-index-page" type="number" min="1" max={pageCount} value={pageDraft} onChange={event=>setPageDraft(event.target.value)} aria-label={locale === 'es' ? 'Número de página' : 'Page number'} />
                  <span>{locale === 'es' ? `de ${pageCount}` : `of ${pageCount}`}</span>
                  <button type="submit">{locale === 'es' ? 'Ir' : 'Go'}</button>
                </form>
              </nav>
            </>}
          </QueryState>
        </section>
      </div>
      <aside className={s.sidebar}>
        <AssistantPanel locale={locale} subject={subject} />
        <NextWorkCard locale={locale} subject={subject} />
        <section className={s.callout}>
          <img className={s.calloutMask} src={calloutMask} alt="" />
          <img className={s.calloutDecoration} src={calloutDecoration} alt="" />
          <div className={s.calloutContent}><h2>{locale === 'es' ? 'Explora con IA' : 'Explore with AI'}</h2><p>{locale === 'es' ? 'Explica, practica, resume y más' : 'Explain, practice, summarize, and more'}</p><Link to={`/estudiante/agentes?subject=${encodeURIComponent(subject)}`}>{locale === 'es' ? 'Abrir asistente' : 'Open assistant'}</Link></div>
        </section>
      </aside>
    </div>
  </div>;
}

const assistantItems = [
  { icon: assistantExplain, esTitle: 'Explica', enTitle: 'Explain', esDescription: 'Explícame paso a paso', enDescription: 'Explain it step by step', agent: 'explain' },
  { icon: assistantResum, esTitle: 'ResumIA', enTitle: 'Summarize', esDescription: 'Resúmenes con citas SEP', enDescription: 'Summaries with SEP citations', agent: 'summarize' },
  { icon: assistantHighlight, esTitle: 'Destaca', enTitle: 'Highlight', esDescription: 'Lo más importante del tema', enDescription: 'The most important ideas', agent: 'highlight' },
  { icon: assistantSearch, esTitle: 'Busca', enTitle: 'Search', esDescription: 'Búsqueda rápida (clase)', enDescription: 'Quick class search', agent: 'search' },
] as const;

/** Pending work for one subject (the two oldest), shared with the book and unit pages. */
export function NextWorkCard({ locale, subject }: { locale: 'es' | 'en'; subject: string }) {
  const work = useQuery({ queryKey: ['student', 'work', 'subject'], queryFn: () => student.work() });
  const pending = useMemo<WorkItem[]>(() => {
    const assignments: WorkItem[] = (work.data?.assignments ?? []).filter(item => item.submission_id === null && (!subject || item.subject === subject)).map(item => ({ ...item, kind: 'assignment' as const }));
    const quizzes: WorkItem[] = (work.data?.quizzes ?? []).filter(item => item.submitted_at === null && (!subject || item.subject === subject)).map(item => ({ ...item, kind: 'quiz' as const }));
    return [...assignments, ...quizzes].sort((a, b) => a.created_at - b.created_at).slice(0, 2);
  }, [subject, work.data]);
  return <section className={s.nextCard}><div className={s.nextHeader}><h2>{locale === 'es' ? 'Próxima tarea' : 'Next assignment'}</h2><Link to="/estudiante/trabajo">{locale === 'es' ? 'Ver todas' : 'View all'}<img className={s.arrowRight} src={arrowRight} alt="" /></Link></div><QueryState query={work}>{() => pending.length === 0 ? <p className={s.empty}>{locale === 'es' ? 'No tienes tareas pendientes.' : 'You have no pending work.'}</p> : <ul className={s.workList}>{pending.map(item => <WorkRow key={`${item.kind}-${item.id}`} item={item} locale={locale} />)}</ul>}</QueryState></section>;
}

export function AssistantPanel({ locale, subject }: { locale: 'es' | 'en'; subject: string }) {
  return <section className={s.assistantCard}>
    <div className={s.assistantHeader}><h2>{locale === 'es' ? 'Asistente IA' : 'AI assistant'}</h2><Link to={`/estudiante/agentes?subject=${encodeURIComponent(subject)}`}>{locale === 'es' ? 'Ver todas' : 'View all'}<img className={s.arrowRight} src={arrowRight} alt="" /></Link></div>
    <ul className={s.assistantList}>
      {assistantItems.map(item => <li key={item.agent}><Link className={s.assistantRow} to={`/estudiante/agentes?subject=${encodeURIComponent(subject)}&agent=${item.agent}`}><span className={s.assistantIcon}><img src={item.icon} alt="" /></span><span className={s.assistantCopy}><strong>{locale === 'es' ? item.esTitle : item.enTitle}</strong><span>{locale === 'es' ? item.esDescription : item.enDescription}</span></span><img className={s.assistantChevron} src={subjectChevron} alt="" /></Link></li>)}
    </ul>
  </section>;
}

function TocRow({ item, number, subject }: { item: TocItem; number: number; subject: string }) {
  // The subject's TOC rows don't carry the subject, so the page passes it on for the reader's breadcrumb and AI context.
  const to = item.id ? unitPath(item.book_title, { ...item, subject: item.subject || subject }) : `/estudiante/agentes?subject=${encodeURIComponent(item.subject ?? item.book_title)}&topic=${encodeURIComponent(item.unit_name)}`;
  return <Link className={`${s.tocRow} ${number === 1 ? s.firstRow : ''}`} to={to}><span className={s.number}>{number}</span><span className={s.rowTitle}>{item.unit_name}</span><img className={s.tocChevron} src={subjectChevron} alt="" /></Link>;
}

function WorkRow({ item, locale }: { item: WorkItem; locale: 'es' | 'en' }) {
  const href = item.kind === 'assignment' ? `/estudiante/trabajo/tarea/${item.id}` : `/estudiante/trabajo/quiz/${item.id}`;
  const date = item.kind === 'assignment' ? item.due_at : null;
  return <li><Link className={s.workRow} to={href}><span className={s.workIcon}><img src={taskIcon} alt="" /></span><span className={s.workCopy}><strong>{item.title}</strong><span>{date ? formatDate(date, locale, { day: 'numeric', month: 'short' }) : item.kind === 'quiz' ? (locale === 'es' ? 'Cuestionario' : 'Quiz') : ''}</span></span><img className={s.assistantChevron} src={subjectChevron} alt="" /></Link></li>;
}
