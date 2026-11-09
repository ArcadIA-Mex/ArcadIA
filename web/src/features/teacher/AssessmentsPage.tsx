import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, FileText, MoreVertical, Plus, Search, Upload } from 'lucide-react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { TeacherAssignmentListItem } from '@/api';
import { teacher } from '@/api';
import { classLabel } from '@shared/classes/classLabel';
import { gradeKey, intlLocale, useI18n } from '@/i18n';
import { EmptyState, QueryState, Select, buttonClass } from '@/ui';
import { TeacherFrame } from './TeacherFrame';
import styles from './assessments.module.css';

type AssignmentClass = { subject: string; grade: number; group_name: string };
// A class can have several timetable rows; assignments use this identity.
const classKey = (item: AssignmentClass) => JSON.stringify([item.subject, item.grade, item.group_name]);
const PAGE_SIZE = 10;

export function AssessmentsPage() {
  const { t, locale } = useI18n();
  const [selectedClass, setSelectedClass] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const list = useQuery({ queryKey: ['teacher', 'assignments'], queryFn: () => teacher.assignments() });

  const actions = <div className={styles.heroActions}>
    <Link className={styles.massGrader} to="/docente/calificar/subir">
      <Upload size={24} aria-hidden="true" />
      <span><strong>{t('teacherUiMassGrader')}</strong><span>{t('gradeFlowMassGraderShort')}</span></span>
    </Link>
    <Link className={`${buttonClass()} ${styles.create}`} to="/docente/tareas/nueva?from=assessments"><Plus size={20} aria-hidden="true" />{t('teacherUiCreateAssignment')}</Link>
  </div>;

  return <TeacherFrame surface title={t('teacherUiAssessments')} subtitle={t('teacherUiAssessmentsSubtitle')} heroFooter={actions} className={styles.page}>
    <QueryState query={classes}>{classRows => <QueryState query={list}>{assignments => {
      // Retain classes with past assignments as well as classes with no work yet.
      const availableClasses = [...new Map([...classRows, ...assignments].map(item => [classKey(item), item])).entries()];
      const needle = query.trim().toLocaleLowerCase();
      // Work waiting for review first, most papers first; then the newest.
      const rows = assignments
        .filter(item => (!selectedClass || classKey(item) === selectedClass) && (!needle || `${item.title} ${item.subject}`.toLocaleLowerCase().includes(needle)))
        .sort((a, b) => b.pending_count - a.pending_count || b.created_at - a.created_at);
      const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
      const current = Math.min(page, pages - 1);
      const visible = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
      return <>
        <div className={styles.filters}>
          <label className={styles.search}>
            <Search size={20} aria-hidden="true" />
            <span className="sr-only">{t('gradeFlowSearchAssignments')}</span>
            <input type="search" placeholder={t('gradeFlowSearchAssignments')} value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} />
          </label>
          <Select label={t('teacherUiClass')} value={selectedClass} onChange={event => { setSelectedClass(event.target.value); setPage(0); }} options={[
            { value: '', label: t('teacherUiAllClasses') },
            ...availableClasses.map(([value, item]) => ({ value, label: classLabel(item, locale) })),
          ]} />
        </div>
        {rows.length === 0 ? <EmptyState title={query.trim() ? t('gradeFlowNoSearchResults') : selectedClass ? t('teacherUiNoAssignmentsForThisClassYet') : t('teacherUiNoAssignmentsYet')} /> : <>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className="sr-only">{t('teacherUiAssessments')}</caption>
              <thead><tr>
                <th scope="col">{t('gradeFlowColAssignment')}</th>
                <th scope="col">{t('teacherUiClass')}</th>
                <th scope="col" className={styles.num}>{t('gradeFlowColSubmissions')}</th>
                <th scope="col">{t('gradeFlowColCreated')}</th>
                <th scope="col"><span className="sr-only">{t('gradeFlowActions')}</span></th>
              </tr></thead>
              <tbody>{visible.map(item => <Row key={item.id} item={item} />)}</tbody>
            </table>
          </div>
          <div className={styles.footer}>
            <span aria-live="polite">{t('gradeFlowShowing', { from: current * PAGE_SIZE + 1, to: current * PAGE_SIZE + visible.length, total: rows.length })}</span>
            {pages > 1 && <nav className={styles.pager} aria-label={t('gradeFlowPagination')}>
              <button type="button" aria-label={t('teacherUiPrevious')} disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronLeft size={20} /></button>
              {Array.from({ length: pages }, (_, i) => <button key={i} type="button" aria-current={i === current ? 'page' : undefined} aria-label={t('gradeFlowPage', { page: i + 1 })} onClick={() => setPage(i)}>{i + 1}</button>)}
              <button type="button" aria-label={t('teacherUiNext')} disabled={current === pages - 1} onClick={() => setPage(current + 1)}><ChevronRight size={20} /></button>
            </nav>}
          </div>
        </>}
      </>;
    }}</QueryState>}</QueryState>
  </TeacherFrame>;

  function Row({ item }: { item: TeacherAssignmentListItem }) {
    const href = `/docente/tareas/${encodeURIComponent(item.id)}?from=assessments`;
    const tone = item.assignment_type === 'upload' ? styles.toneCoral : item.pending_count ? styles.toneGreen : styles.toneLavender;
    return <tr>
      <td>
        <div className={styles.assignment}>
          <span className={`${styles.fileIcon} ${tone}`} aria-hidden="true"><FileText size={22} /></span>
          <span><Link to={`${href}&tab=resumen`} className={styles.title}>{item.title}</Link><span className={styles.subject}>{item.subject}</span></span>
        </div>
      </td>
      <td className={styles.muted} data-label={t('teacherUiClass')}>{t(gradeKey(item.grade))} · {item.group_name}</td>
      <td className={`${styles.num} ${styles.count}`} data-label={t('gradeFlowColSubmissions')}>{item.submission_count ?? 0}</td>
      <td className={styles.muted} data-label={t('gradeFlowColCreated')}>{Number.isFinite(item.created_at) && item.created_at > 0 ? <time dateTime={new Date(item.created_at * 1000).toISOString()}>{relativeDate(item.created_at * 1000)}</time> : '—'}</td>
      <td>
        <div className={styles.rowActions}>
          {item.pending_count > 0
            ? <Link className={`${buttonClass('primary', { size: 'sm' })} ${styles.action}`} to={`${href}&tab=entregas`}>{item.pending_count === 1 ? t('gradeFlowReviewOne') : t('gradeFlowReviewN', { count: item.pending_count })}<ArrowRight size={16} aria-hidden="true" /></Link>
            : <Link className={`${buttonClass('secondary', { size: 'sm' })} ${styles.action}`} to={`${href}&tab=entregas`}>{t('gradeFlowViewAssignment')}<ArrowRight size={16} aria-hidden="true" /></Link>}
          <RowMenu href={href} title={item.title} />
        </div>
      </td>
    </tr>;
  }

  function relativeDate(ms: number) {
    const date = new Date(ms);
    const time = new Intl.DateTimeFormat(intlLocale(locale), { hour: 'numeric', minute: '2-digit' }).format(date);
    const dayDiff = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
    if (dayDiff === 0) return t('gradeFlowToday', { time });
    if (dayDiff === 1) return t('gradeFlowYesterday', { time });
    return new Intl.DateTimeFormat(intlLocale(locale), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(date);
  }
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

function RowMenu({ href, title }: { href: string; title: string }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent | KeyboardEvent) => {
      const el = ref.current;
      if (!el?.open) return;
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !el.contains(event.target as Node)) {
        el.open = false;
        if (event instanceof KeyboardEvent) el.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', close); };
  }, []);
  return <details ref={ref} className={styles.menu}>
    <summary aria-label={t('gradeFlowMoreActions', { title })}><MoreVertical size={20} aria-hidden="true" /></summary>
    <ul>
      <li><Link to={`${href}&tab=resumen`}>{t('gradeFlowTab_resumen')}</Link></li>
      <li><Link to={`${href}&tab=entregas`}>{t('gradeFlowTab_entregas')}</Link></li>
      <li><Link to={`${href}&tab=rubrica`}>{t('gradeFlowTab_rubrica')}</Link></li>
      <li><Link to={`${href}&tab=ajustes`}>{t('gradeFlowTab_ajustes')}</Link></li>
    </ul>
  </details>;
}
