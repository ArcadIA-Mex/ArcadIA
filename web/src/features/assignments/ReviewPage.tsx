import { GenerateUploadRubric } from '@/features/assignments/GenerateUploadRubric';
import { RetryGrading } from './RetryGrading';
import { storedGradeErrorKey } from '@/api/errors';
import { FileDrop } from '@/features/files/FileDrop';
import { readFileAsBase64 } from '@/features/files/readFileAsBase64';
import { RubricInterpreter, type RubricPlan } from './RubricInterpreter';
import { put } from '@/api/client';
import { useFeatureView } from '@/features/usage/useFeatureView';
import { SubmissionPreview } from '@/features/work/SubmissionPreview';
import styles from './review.module.css';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { messageForError, teacher } from '@/api';
import type { AssignmentSubmissionsResponse } from '@/api';
import { formatDateTime, gradeKey, useI18n } from '@/i18n';
import { ArrowRight, Check, CheckSquare, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, FileText, ListChecks, MoreVertical, Pencil, Search, Send, Sparkles, Upload, Users } from 'lucide-react';
import { parseAnswers } from '@/lib/submission';
import { Badge, Button, Card, CardHeader, EmptyState, FormError, MathText, Muted, QueryState, RichText, Stack, TextArea, TextField, useConfirm, useToast, buttonClass } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';

type Submission = AssignmentSubmissionsResponse['submissions'][number];
type Completion = ReturnType<typeof completionStage>;
type Sort = 'name_asc' | 'name_desc' | 'score_desc' | 'recent';
const SORTS: Sort[] = ['name_asc', 'name_desc', 'score_desc', 'recent'];
const PAGE_SIZE = 10;

/** Existing API's explicit teacher review-and-release workflow. No invented approval states. */
export function ReviewPage() {
  const { id = '' } = useParams();
  useFeatureView('grading_review', id);
  const { t, locale } = useI18n();
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [sort, setSort] = useState<Sort>('name_asc');
  // Bumped to open the rubric editor from the header or the submissions card.
  const [rubricRequest, setRubricRequest] = useState(0);
  const openRubric = () => { setRubricRequest(n => n + 1); document.getElementById('rubrica')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }); };
  const confirm = useConfirm();
  const qc = useQueryClient();
  const toast = useToast();
  const { hash, pathname } = useLocation();
  const publish = useMutation({
    mutationFn: ({submissionIds, rubricVersion}: {submissionIds:string[]; rubricVersion:number}) => teacher.releaseSelected(id, submissionIds, rubricVersion),
    onSuccess: result => {
      setSelection([]);
      toast.success(`${t('gradingReleased')}: ${result.published}`);
      void qc.invalidateQueries({queryKey:['teacher']});
    },
    onError: error => toast.error(messageForError(error, t('errors.generic'))),
  });
  const [params] = useSearchParams();
  const selectedStudentId = params.get('student');
  const fromAssessments = params.get('from') === 'assessments';
  const detail = useQuery({
    queryKey: ['teacher', 'assignment-submissions', id],
    queryFn: () => teacher.assignmentSubmissions(id),
  });
  const grade = useMutation({
    mutationFn: ({ rubric, max, submissionIds }: { rubric: string; max: number; submissionIds?: string[] }) => teacher.aiGradeAssignment(id, rubric, max, submissionIds),
    onSuccess: result => { setSelection([]); toast.success(result.graded ? t('review.aiGraded', { n: result.graded }) : t('review.aiNothing')); void qc.invalidateQueries({ queryKey: ['teacher'] }); },
    onError: err => toast.error(messageForError(err, t('errors.generic'))),
  });
  const dueAt = detail.data?.assignment.due_at ?? null;
  const [, setDeadlineTick] = useState(0);

  // The roster has no polling when grading is idle, so schedule a render at the deadline
  // to move unsubmitted students from "Unsubmitted" to "Late" without reopening the page.
  useEffect(() => {
    if (dueAt === null) return;
    const deadline = dueAt * 1000;
    if (deadline <= Date.now()) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const refreshAtDeadline = () => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        setDeadlineTick(tick => tick + 1);
        return;
      }
      // Long deadlines can exceed the platform's maximum timeout, so recheck in bounded intervals.
      timer = setTimeout(refreshAtDeadline, Math.min(remaining + 1, 2_147_000_000));
    };
    refreshAtDeadline();

    return () => { if (timer !== null) clearTimeout(timer); };
  }, [dueAt]);

  // Links from the assessments list can point at #entregas or #rubrica.
  const loaded = !!detail.data;
  useEffect(() => {
    if (!loaded || !hash) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView?.({ block: 'start' });
  }, [loaded, hash]);

  const a = detail.data?.assignment;
  const backQuery = fromAssessments ? '?from=assessments' : '?';
  const subtitle = a ? [`${t(gradeKey(a.grade))} · ${a.group_name}`, a.subject, a.due_at ? t('review.dueLabel', { date: formatDateTime(a.due_at, locale) }) : null].filter(Boolean).join(' · ') : undefined;
  const upload = a?.assignment_type === 'upload';
  const plan = parsePlan(a?.rubric_plan);
  const ungraded = detail.data?.submissions.filter(s => !s.released).length ?? 0;
  const runGradeAll = () => { if (a) grade.mutate({ rubric: a.rubric ?? '', max: a.max_score }); };
  const headerActions = a && !selectedStudentId ? <div className={styles.headerActions}>
    <HeaderMenu id={id} title={a.title} />
    {upload
      ? (plan || a.rubric?.trim()) ? <Link className={`${buttonClass('primary')} ${styles.gradeAll}`} to={`/docente/calificar/subir?assignment=${encodeURIComponent(id)}`}><Upload size={18} aria-hidden="true" />{t('massManageMatching')}</Link>
        : <Button className={styles.gradeAll} icon={<ListChecks size={18} />} onClick={openRubric}>{t('gradeFlowAddRubricToGrade')}</Button>
      : !plan ? <Button className={styles.gradeAll} icon={<ListChecks size={18} />} onClick={openRubric}>{t(a.rubric?.trim() ? 'gradeFlowConfirmRubricToGrade' : 'gradeFlowAddRubricToGrade')}</Button>
      : <Button className={styles.gradeAll} icon={<Sparkles size={18} />} loading={grade.isPending} disabled={ungraded === 0} onClick={runGradeAll}>{t('gradeFlowGradeAllHeader')}</Button>}
  </div> : undefined;

  // Reviewing one student: the header steps through the class in roster order.
  const ordered = detail.data ? rosterOf(detail.data) : [];
  const position = selectedStudentId ? ordered.findIndex(student => student.id === selectedStudentId) : -1;
  const studentHrefFor = (studentId: string) => `${pathname}?${fromAssessments ? 'from=assessments&' : ''}student=${encodeURIComponent(studentId)}`;
  const switcher = position >= 0 ? <nav className={styles.switcher} aria-label={t('gradeFlowStudentNav')}>
    {position > 0 ? <Link to={studentHrefFor(ordered[position - 1]!.id)} aria-label={t('gradeFlowPrevStudent')}><ChevronLeft size={20} /></Link> : <span aria-hidden="true"><ChevronLeft size={20} /></span>}
    <span className={styles.switcherName}><strong>{ordered[position]!.nombre} {ordered[position]!.apellido}</strong><span>{t('gradeFlowStudentOf', { n: position + 1, total: ordered.length })}</span></span>
    {position < ordered.length - 1 ? <Link to={studentHrefFor(ordered[position + 1]!.id)} aria-label={t('gradeFlowNextStudent')}><ChevronRight size={20} /></Link> : <span aria-hidden="true"><ChevronRight size={20} /></span>}
  </nav> : undefined;
  const back = selectedStudentId
    ? { to: `${pathname}${fromAssessments ? '?from=assessments' : ''}#entregas`, label: t('gradeFlowBackToSubmissions'), current: position >= 0 ? `${ordered[position]!.nombre} ${ordered[position]!.apellido}` : (a?.title ?? t('assign.title')) }
    : { to: fromAssessments ? '/docente/calificar' : '/docente/tareas', label: fromAssessments ? t('teacherUiAssessments') : t('review.back'), current: a?.title ?? t('assign.title') };

  return <TeacherFrame surface title={a?.title ?? t('assign.title')} subtitle={subtitle} heroFooter={selectedStudentId ? switcher : headerActions} back={back}>
    <QueryState query={detail}>{d => {
      // Keep each row keyed by the student's ID; a submission has its own, different ID.
      const roster = new Map<string, RosterStudent>(d.students.map(student => [student.id, { ...student }] as const));
      // Retain submissions from students no longer active, and attach work without replacing the roster ID.
      d.submissions.forEach(submission => roster.set(submission.student_id, {
        id: submission.student_id,
        nombre: submission.nombre,
        apellido: submission.apellido,
        submission,
      }));
      const autoGrading = upload && !!d.assignment.rubric;
      const allStudents = [...roster.values()];
      const completionOf = (student: RosterStudent) => completionStage(student, d.assignment.due_at);
      const query = search.trim().toLocaleLowerCase();
      const byName = (x: RosterStudent, y: RosterStudent) => x.apellido.localeCompare(y.apellido) || x.nombre.localeCompare(y.nombre);
      const students = allStudents
        .filter(student => (!query || `${student.nombre} ${student.apellido}`.toLocaleLowerCase().includes(query)) && (!stageFilter || completionOf(student) === stageFilter))
        .sort((x, y) => sort === 'name_desc' ? byName(y, x)
          : sort === 'score_desc' ? (y.submission?.ai_score ?? -1) - (x.submission?.ai_score ?? -1) || byName(x, y)
          : sort === 'recent' ? (y.submission?.submitted_at ?? 0) - (x.submission?.submitted_at ?? 0) || byName(x, y)
          : byName(x, y));
      const stagesPresent = [...new Set(allStudents.map(completionOf))];
      // Unreleased work can be selected: to grade it with AI, or to publish it once it is releasable.
      const selectable = allStudents.flatMap(({ submission: s }) => s && !s.released ? [s.id] : []);
      const releasable = new Set(allStudents.flatMap(({ submission: s }) => s?.canRelease ? [s.id] : []));
      const chosen = selectable.filter(sid => selection.includes(sid));
      const chosenReleasable = chosen.filter(sid => releasable.has(sid));
      const pageCount = Math.max(1, Math.ceil(students.length / PAGE_SIZE));
      const current = Math.min(page, pageCount - 1);
      const studentHref = (studentId: string) => `${backQuery}${fromAssessments ? '&' : ''}student=${encodeURIComponent(studentId)}`;
      const toggle = (sid: string, on: boolean) => setSelection(on ? [...new Set([...selection, sid])] : selection.filter(x => x !== sid));
      const selected = allStudents.find(student => student.id === selectedStudentId);
      const selectedSubmission = selected?.submission;

      if (selectedStudentId) return <>
        {!selected ? <EmptyState title={t('teacherUiStudentNotFound')} /> : selectedSubmission
          ? <SubmissionCard key={selectedSubmission.id} assignment={d.assignment} submission={selectedSubmission} />
          : <Card><CardHeader title={`${selected.nombre} ${selected.apellido}`} /><EmptyState title={t('teacherUiNoSubmission')} /></Card>}
      </>;

      return <div className={styles.flow}>
        {d.assignment.instructions?.trim() && <section className={styles.panel} aria-labelledby="flow-instructions">
          <div className={styles.panelTitle}><FileText size={24} aria-hidden="true" /><div><h2 id="flow-instructions">{t('teacherUiInstructions')}</h2><RichText text={d.assignment.instructions} /></div></div>
        </section>}

        <RubricCard key={`${id}:${d.assignment.rubric_plan}`} editRequest={rubricRequest} id={id} instructions={d.assignment.instructions} upload={upload} rubric={d.assignment.rubric} savedPlan={d.assignment.rubric_plan} max={d.assignment.max_score} />

        <section id="entregas" className={styles.panel} aria-labelledby="flow-submissions">
          <div className={styles.panelHead}>
            <div className={styles.panelTitle}><Users size={24} aria-hidden="true" /><h2 id="flow-submissions">{t('gradeFlowSubmissionsTitle', { count: allStudents.length })}</h2></div>
            <div className={styles.panelActions}>
              {!upload && <Button variant="secondary" size="sm" icon={<Sparkles size={16} />} disabled={!plan || !chosen.length || grade.isPending} onClick={() => grade.mutate({ rubric: d.assignment.rubric ?? '', max: d.assignment.max_score, submissionIds: chosen })}>{t('gradeFlowGradeSelected', { count: chosen.length })}</Button>}
              <Button size="sm" icon={<Send size={16} />} loading={publish.isPending} disabled={!chosenReleasable.length} onClick={async () => {
                const label = t('gradingReleaseSelected');
                if (await confirm({title:label, message:t('gradingReleaseMessage',{count:chosenReleasable.length}), confirmLabel:label})) publish.mutate({submissionIds:chosenReleasable, rubricVersion:d.assignment.rubric_version ?? 0});
              }}>{t('gradingRelease')} ({chosenReleasable.length})</Button>
            </div>
          </div>
          {upload && <RetryGrading assignmentId={id} />}
          {!upload && !plan && <p className={styles.needsRubric}><ListChecks size={18} aria-hidden="true" /><span>{t('gradeFlowNeedsPlanLong')}</span><button type="button" onClick={openRubric}>{t(d.assignment.rubric?.trim() ? 'gradeFlowConfirmRubric' : 'gradeFlowAddRubric')}</button></p>}
          <div className={styles.toolbar}>
            <label className={styles.search}><Search size={18} aria-hidden="true" /><span className="sr-only">{t('gradeFlowSearch')}</span>
              <input type="search" placeholder={t('gradeFlowSearch')} value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} /></label>
            <label className={styles.filter}><span className="sr-only">{t('teacherUiStage')}</span>
              <select value={stageFilter} onChange={event => { setStageFilter(event.target.value); setPage(0); }}>
                <option value="">{t('teacherUiStage')}</option>
                {stagesPresent.map(stage => <option key={stage} value={stage}>{t(`teacherUiStage_${stage}`)}</option>)}
              </select></label>
            <label className={styles.filter}><span className="sr-only">{t('gradeFlowSort')}</span>
              <select value={sort} onChange={event => setSort(event.target.value as Sort)}>
                {SORTS.map(value => <option key={value} value={value}>{t(`gradeFlowSort_${value}`)}</option>)}
              </select></label>
          </div>
          {grade.isPending ? <div className={styles.grading} role="status" aria-live="polite">
            <Sparkles size={36} aria-hidden="true" className={styles.gradingIcon} />
            <h2>{t('gradeFlowGrading')}</h2>
            <p>{(grade.variables?.submissionIds?.length ?? ungraded) === 1 ? t('gradeFlowGradingTextOne') : t('gradeFlowGradingText', { count: grade.variables?.submissionIds?.length ?? ungraded })}</p>
            <span className={styles.indeterminate} aria-hidden="true"><span /></span>
            <Muted>{t('gradeFlowGradingNote')}</Muted>
          </div> : allStudents.length === 0 ? <EmptyState title={t('teacherUiNoStudents')} /> : <>
            <div className={styles.tableWrap}>
              <table className={styles.subsTable}>
                <caption className="sr-only">{t('teacherUiRosterCaption')}</caption>
                <thead><tr>
                  <th scope="col" className={styles.checkCell}>{selectable.length > 0 && <input className={styles.gradeCheckbox} type="checkbox" aria-label={t('gradingSelectAll')} checked={chosen.length === selectable.length} onChange={event => setSelection(event.target.checked ? selectable : [])} />}</th>
                  <th scope="col">{t('teacherUiStudent')}</th>
                  <th scope="col">{t('teacherUiStage')}</th>
                  <th scope="col" className={styles.center}>{t('gradeFlowAiScore')}</th>
                  <th scope="col" className={styles.center}>{t('gradeFlowGradingStatus')}</th>
                  <th scope="col" className={styles.center}>{t('gradeFlowActions')}</th>
                </tr></thead>
                <tbody>{students.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE).map(student => {
                  const s = student.submission;
                  const isSelectable = !!s && !s.released;
                  const isChecked = !!s && selection.includes(s.id);
                  return <tr key={student.id} className={isChecked ? styles.rowSelected : undefined} onClick={event => {
                    if (!isSelectable || (event.target instanceof Element && event.target.closest('a, button, input, label'))) return;
                    toggle(s!.id, !isChecked);
                  }}>
                    <td className={styles.checkCell}>{isSelectable && <input className={styles.gradeCheckbox} type="checkbox" aria-label={`${t('gradingSelect')} ${student.nombre} ${student.apellido}`} checked={isChecked} onChange={event => toggle(s!.id, event.target.checked)} />}</td>
                    <td><Link id={`flow-student-${student.id}`} className={styles.studentLink} to={studentHref(student.id)}>{student.nombre} {student.apellido}</Link></td>
                    <td><CompletionBadge stage={completionOf(student)} /></td>
                    <td className={`${styles.center} ${styles.score}`}>{s?.ai_score != null ? `${s.ai_score} / ${d.assignment.max_score}` : '—'}</td>
                    <td className={styles.center}><GradingStatus submission={s} autoGrading={autoGrading} max={d.assignment.max_score} /></td>
                    <td className={styles.center}><Link className={`${styles.reviewLink} ${s ? styles.reviewLinkPrimary : ''}`} to={studentHref(student.id)} aria-describedby={`flow-student-${student.id}`}>{t('gradeFlowReview')}<ArrowRight size={16} aria-hidden="true" /></Link></td>
                  </tr>;
                })}</tbody>
              </table>
              {students.length === 0 && <p className={styles.noMatches}>{t('gradeFlowNoMatches')}</p>}
            </div>
            <div className={styles.bulkBar}>
              <span className={styles.selectedCount}>{chosen.length > 0 && <CheckSquare size={20} aria-hidden="true" />}<strong>{t('gradeFlowSelected', { count: chosen.length })}</strong></span>
              <nav className={styles.pager} aria-label={t('gradeFlowPagination')}>
                <Button variant="secondary" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>{t('teacherUiPrevious')}</Button>
                <span>{current + 1} / {pageCount}</span>
                <Button variant="secondary" size="sm" disabled={current + 1 >= pageCount} onClick={() => setPage(current + 1)}>{t('teacherUiNext')}<ChevronRight size={16} aria-hidden="true" /></Button>
              </nav>
            </div>
          </>}
        </section>
      </div>;
    }}</QueryState>
  </TeacherFrame>;
}

function rosterOf(d: AssignmentSubmissionsResponse): RosterStudent[] {
  const roster = new Map<string, RosterStudent>(d.students.map(student => [student.id, { ...student }] as const));
  d.submissions.forEach(submission => roster.set(submission.student_id, { id: submission.student_id, nombre: submission.nombre, apellido: submission.apellido, submission }));
  return [...roster.values()].sort((x, y) => x.apellido.localeCompare(y.apellido) || x.nombre.localeCompare(y.nombre));
}

function HeaderMenu({ id, title }: { id: string; title: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const ref = useRef<HTMLDetailsElement>(null);
  const csv = useMutation({
    mutationFn: () => teacher.assignmentCsv(id),
    onSuccess: ({ csv: text, filename }) => {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    onError: err => toast.error(messageForError(err, t('errors.generic'))),
  });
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
      <li><button type="button" disabled={csv.isPending} onClick={() => { csv.mutate(); if (ref.current) ref.current.open = false; }}><Download size={16} aria-hidden="true" />{t('gradeFlowCsv')}</button></li>
    </ul>
  </details>;
}

function CompletionBadge({ stage }: { stage: Completion }) {
  const { t } = useI18n();
  const tone = stage === 'returned' ? 'success' : stage === 'pending' || stage === 'late_submission' ? 'warning' : 'info';
  return <Badge tone={tone}>{t(`teacherUiStage_${stage}`)}</Badge>;
}

function GradingStatus({ submission: s, autoGrading, max }: { submission?: Submission; autoGrading: boolean; max: number }) {
  const { t } = useI18n();
  if (!s) return <>—</>;
  if (['grade_rubric_changed', 'Rubric changed. Regrading required.'].includes(s.grading_error ?? '')) return <span className={`${styles.status} ${styles.statusWarn}`}>{t('gradingNeedsRegrading')}</span>;
  if (s.released) return <span className={`${styles.status} ${styles.statusDone}`}><Check size={14} aria-hidden="true" />{t('gradeFlowStatus_released')}{s.score != null ? ` · ${s.score} / ${max}` : ''}</span>;
  if (autoGrading && (s.state === 'queued' || s.state === 'grading' || s.state === 'failed')) return <span className={`${styles.status} ${s.state === 'failed' ? styles.statusWarn : ''}`}>{t(`teacherUiStage_${s.state}`)}</span>;
  if (s.grading_error) return <span className={`${styles.status} ${styles.statusWarn}`}>{t('gradeFlowStatus_failed')}</span>;
  if (s.grading_method === 'manual' && s.score != null) return <span className={styles.status}>{t('gradeFlowStatus_manual')}</span>;
  if (s.ai_score != null) return <span className={`${styles.status} ${styles.statusAi}`}><Sparkles size={14} aria-hidden="true" />{t('gradeFlowStatus_ai')}</span>;
  return <>—</>;
}

function parsePlan(raw?: string | null): RubricPlan | null {
  try { return raw ? JSON.parse(raw) as RubricPlan : null; } catch { return null; }
}

type RosterStudent = AssignmentSubmissionsResponse['students'][number] & { submission?: Submission };

/** Where the student is in handing in the work; grading progress has its own column. */
function completionStage(student: RosterStudent, dueAt: number | null) {
  const s = student.submission;
  if (!s) return dueAt !== null && dueAt * 1000 < Date.now() ? 'late' : 'unsubmitted';
  if (s.released) return 'returned';
  if (dueAt !== null && s.submitted_at > dueAt) return 'late_submission';
  return 'pending';
}

function RubricCard({ id, rubric, max, savedPlan, upload, instructions, editRequest = 0 }: { id: string; rubric: string | null; max: number; savedPlan?: string | null; upload: boolean; instructions:string; editRequest?: number }) {
  const [rubricUncertain,setRubricUncertain] = useState(false);
  const [source, setSource] = useState(rubric ?? '');
  const [plan, setPlan] = useState<RubricPlan | null>(() => parsePlan(savedPlan));
  const [editing, setEditing] = useState(upload && !rubric?.trim());
  const [open, setOpen] = useState(true);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const { t } = useI18n();
  const qc = useQueryClient();
  const bodyRef = useRef<HTMLDivElement>(null);
  async function importRubric(file: File) {
    setReading(true); setError('');
    try {
      const data = await readFileAsBase64(file, t('teacherUiMassGradingCouldNotReadFile'));
      const result = await teacher.uploadRubric({ filename: file.name, file_data: data });
      setSource(result.text); setPlan(null); setRubricUncertain(!!result.lowConfidence);
    } catch (error) { setError(messageForError(error, t('errors.generic'))); }
    finally { setReading(false); }
  }
  const startEditing = (pickFile: boolean) => {
    setSource(plan?.source ?? rubric ?? ''); setError(''); setEditing(true); setOpen(true);
    if (pickFile) setTimeout(() => bodyRef.current?.querySelector<HTMLInputElement>('input[type="file"]')?.click(), 0);
  };
  const lastRequest = useRef(editRequest);
  useEffect(() => {
    if (editRequest === lastRequest.current) return;
    lastRequest.current = editRequest;
    setSource(plan?.source ?? rubric ?? ''); setError(''); setEditing(true); setOpen(true);
  }, [editRequest, plan, rubric]);
  const points = plan?.mode !== 'weighted' && plan?.criteria.every(item => item.maxPoints !== null) && plan.criteria.length
    ? plan.criteria.reduce((sum, item) => sum + (item.maxPoints ?? 0), 0) : max;
  const unit = plan?.mode === 'weighted' ? '%' : '';
  return <section id="rubrica" className={styles.panel} aria-labelledby="flow-rubric">
    <div className={styles.panelHead}>
      <div className={styles.panelTitle}><ListChecks size={24} aria-hidden="true" /><h2 id="flow-rubric">{t('teacherUiMassGradingRubric')} <span className={styles.points}>({t('gradeFlowPointsTotal', { points })})</span></h2></div>
      <div className={styles.panelActions}>
        {editing ? <Button variant="ghost" size="sm" disabled={reading} onClick={() => { setEditing(false); setError(''); }}>{t('gradingCancel')}</Button> : <>
          <Button variant="secondary" size="sm" icon={<Upload size={16} />} onClick={() => startEditing(true)}>{t('gradeFlowUploadRubric')}</Button>
          <Button variant="secondary" size="sm" icon={<Pencil size={16} />} onClick={() => startEditing(false)}>{t('gradeFlowEditRubric')}</Button>
        </>}
        <button type="button" className={styles.collapse} aria-expanded={open} aria-controls="flow-rubric-body" aria-label={t(open ? 'gradingHide' : 'gradingShow')} onClick={() => setOpen(!open)}>{open ? <ChevronUp size={20} /> : <ChevronDown size={20} />}</button>
      </div>
    </div>
    <div id="flow-rubric-body" ref={bodyRef} hidden={!open}>
      {editing ? <Stack gap={3}>
        <FileDrop label={t('teacherUiMassGradingChooseRubric')} hint={t('teacherUiMassGradingRubricFileHint')} accept=".pdf,.docx,.txt,.png,.jpg,.jpeg" maxBytes={10*1024*1024} maxFiles={1} disabled={reading} onFiles={files => { if (files[0]) void importRubric(files[0]); }} onReject={setError}/>
        {reading && <p role="status">{t('teacherUiMassGradingReadingRubric')}</p>}
        <TextArea label={t('teacherUiMassGradingCriteria')} value={source} maxLength={30000} disabled={reading} onChange={event => setSource(event.target.value)} />
        {!source.trim() && <GenerateUploadRubric instructions={instructions} maxScore={max} onDraft={source => {setSource(source); setPlan(null); setRubricUncertain(false);}}/>}
        <RubricInterpreter lowConfidence={rubricUncertain} source={source} maxScore={max} value={plan} disabled={reading} onConfirm={async next => {
          await put(`/api/teacher/assignments/${encodeURIComponent(id)}/rubric-plan`, next);
          setPlan(next); setEditing(false); await qc.invalidateQueries({queryKey:['teacher','assignment-submissions',id],exact:true});
          void qc.invalidateQueries({queryKey:['teacher','grade-status',id]});
        }} />
        <FormError>{error}</FormError>
      </Stack> : plan && plan.criteria.length > 0 ? <>
        <div className={styles.tableWrap}><table className={styles.rubricTable}>
          <thead><tr><th scope="col">{t('gradeFlowCriterion')}</th><th scope="col">{t('gradeFlowDescription')}</th><th scope="col" className={styles.center}>{t('gradeFlowPoints')}</th></tr></thead>
          <tbody>{plan.criteria.map(item => <tr key={item.id}>
            <th scope="row">{item.label}</th>
            <td>{item.source}{item.levels.length > 0 && <ul className={styles.levels}>{item.levels.map(level => <li key={level.label}><strong>{level.label}:</strong> {level.description}{level.points === null ? '' : ` (${level.points})`}</li>)}</ul>}</td>
            <td className={`${styles.center} ${styles.score}`}>{item.maxPoints === null ? '—' : `${item.maxPoints}${unit}`}</td>
          </tr>)}</tbody>
        </table></div>
        {plan.rules.length > 0 && <div className={styles.rules}><strong>{t('gradeFlowRules')}</strong>{plan.rules.map(rule => <p key={rule.id}>{rule.condition} · {rule.points}<br />{rule.source}</p>)}</div>}
        <p className={styles.total}>{t('gradeFlowTotal', { points })}</p>
      </> : plan ? <p className={styles.rubricText}>{plan.source}</p>
        : rubric?.trim() ? <><p className={styles.rubricText}>{rubric}</p><Muted>{t('gradingEditHelp')}</Muted></>
        : <div className={styles.emptyRubric}>
          <p>{t('gradeFlowNoRubricWhy')}</p>
          <div className={styles.panelActions}>
            <Button size="sm" icon={<Pencil size={16} />} onClick={() => startEditing(false)}>{t('gradeFlowWriteRubric')}</Button>
            <GenerateUploadRubric instructions={instructions} maxScore={max} onDraft={draft => { setSource(draft); setPlan(null); setRubricUncertain(false); setEditing(true); setOpen(true); }} />
          </div>
        </div>}
    </div>
  </section>;
}

function SubmissionCard({ assignment, submission: s }: { assignment: AssignmentSubmissionsResponse['assignment']; submission: Submission }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [manualOverride,setManualOverride] = useState(false);
  const [editVersion,setEditVersion] = useState(assignment.rubric_version);
  const staleEdits = editVersion !== assignment.rubric_version;
  const [scoreEdit,setScore] = useState<string>()
  const [creditEdit,setExtraCredit] = useState<string>()
  const [feedbackEdit,setFeedback] = useState<string>()
  const [editingFeedback, setEditingFeedback] = useState(false);
  const [showCredit, setShowCredit] = useState(() => (s.extra_credit ?? 0) > 0);
  const score = scoreEdit ?? String(s.score != null ? s.score - (s.extra_credit ?? 0) : s.ai_score ?? '')
  const extraCredit = creditEdit ?? String(s.extra_credit ?? 0)
  const feedback = feedbackEdit ?? s.feedback ?? s.ai_feedback ?? ''
  const [error, setError] = useState<string | null>(null);
  const release = useMutation({
    mutationFn: () => teacher.confirmSubmission(s.id, { manualOverride, rubricVersion: editVersion, score: Number(score), extraCredit: Number(extraCredit), feedback: feedback.trim() }),
    onSuccess: () => { toast.success(t('review.released')); void qc.invalidateQueries({ queryKey: ['teacher'] }); },
    onError: err => setError(messageForError(err, t('errors.generic'))),
  });
  async function publish() {
    if (staleEdits) { setError(t('grade_rubric_changed')); return; }
    if (!score.trim() || !Number.isFinite(Number(score)) || Number(score) < 0 || Number(score) > assignment.max_score) {
      setError(t('review.scoreInvalid', { max: assignment.max_score })); return;
    }
    if (!extraCredit.trim() || !Number.isFinite(Number(extraCredit)) || Number(extraCredit) < 0 || Number(extraCredit) > 100) { setError(t('teacherUiExtraCreditInvalid')); return; }
    setError(null);
    if (await confirm({ title: t('mvp.release'), message: t('mvp.releaseBody'), confirmLabel: t('mvp.release') })) release.mutate();
  }
  const statusKey = s.released ? 'reviewStatus.released' : s.grading_method === 'manual' && s.score != null ? 'reviewStatus.manualDraft' : s.ai_score !== null ? 'reviewStatus.draft' : 'reviewStatus.ungraded';
  const finalScore = score.trim() && Number.isFinite(Number(score)) && Number.isFinite(Number(extraCredit)) ? Number(score) + Number(extraCredit) : null;
  const criteria = s.criteria_scores ?? null;
  const questions = !criteria?.length ? s.question_breakdown ?? null : null;
  const breakdownTotal = criteria?.every(row => row.maxPoints !== null) ? criteria.reduce((sum, row) => sum + (row.maxPoints ?? 0), 0) : assignment.max_score;

  return <section className={styles.reviewLayout} aria-label={t('review.panelTitle', { name: `${s.nombre} ${s.apellido}` })}>
    <div className={`${styles.panel} ${styles.workPanel}`}>
      <SubmissionWork assignment={assignment} submission={s} />
    </div>
    <div className={styles.reviewColumn}>
      <section className={styles.panel} aria-labelledby={`ai-${s.id}`}>
        <div className={styles.panelHead}>
          <div className={styles.panelTitle}><Sparkles size={24} aria-hidden="true" /><h2 id={`ai-${s.id}`}>{t('teacherUiAiAssessment')}</h2></div>
          <span className={`${styles.status} ${s.released ? styles.statusDone : styles.statusAi}`}>{!s.released && <Sparkles size={14} aria-hidden="true" />}{t(statusKey)}</span>
        </div>
        {assignment.assignment_type === 'upload' && !s.released && <RetryGrading assignmentId={assignment.id} submissionId={s.id} />}
        {s.grading_error && <FormError>{t(storedGradeErrorKey(s.grading_error))}</FormError>}
        {assignment.assignment_type === 'upload' && !assignment.rubric && s.ai_score === null && !s.grading_error && <Muted>{t('teacherUiMissingRubric')}</Muted>}
        {!s.released && s.status === 'pending' && assignment.rubric && !s.grading_error && <Muted>{t('teacherUiAiGradingIsQueuedOrInProgress')}</Muted>}
        {s.ai_score !== null ? <div className={styles.aiSummary}>
          <p className={styles.aiScore}><span>{t('mvp.draft', { score: s.ai_score })}</span><span> / {assignment.max_score}</span></p>
          {s.ai_feedback && <div className={styles.aiText}><RichText text={s.ai_feedback} /></div>}
        </div> : !s.grading_error && s.status !== 'pending' && <Muted>{t('gradeFlowNoAiYet')}</Muted>}
      </section>

      {(criteria?.length || questions?.length) ? <section className={styles.panel} aria-labelledby={`breakdown-${s.id}`}>
        <h2 id={`breakdown-${s.id}`}>{t('gradeFlowBreakdown')} <span className={styles.points}>({t('gradeFlowPointsTotal', { points: breakdownTotal })})</span></h2>
        <div className={styles.tableWrap}><table className={styles.breakdownTable}>
          <thead><tr><th scope="col">{t('gradeFlowCriterion')}</th><th scope="col" className={styles.center}>{t('gradeFlowAiScore')}</th><th scope="col">{t('gradeFlowFeedback')}</th></tr></thead>
          <tbody>
            {criteria?.map(row => <BreakdownRow key={row.id} label={row.label} sub={row.maxPoints === null ? null : t('gradeFlowPointsTotal', { points: row.maxPoints })} score={row.score} max={row.maxPoints} text={row.explanation} evidence={row.evidence} />)}
            {questions?.map((row, index) => <BreakdownRow key={index} label={t('gradeFlowQuestion', { n: index + 1 })} sub={row.question} score={row.score} max={row.maxPoints} text={row.feedback} evidence={[]} />)}
          </tbody>
        </table></div>
      </section> : null}

      <section className={`${styles.panel} ${styles.finalPanel}`} aria-labelledby={`final-${s.id}`}>
        <h2 id={`final-${s.id}`}>{t('teacherUiFinalScore')}</h2>
        <div className={styles.finalRow}>
          <div className={styles.scoreField}>
            <TextField type="number" min={0} max={assignment.max_score} step={1} label={t('mvp.score', { max: assignment.max_score })} value={score} onChange={e => setScore(e.target.value)} />
            <span aria-hidden="true">/ {assignment.max_score}</span>
          </div>
          <Button variant="secondary" size="sm" icon={<Pencil size={16} />} aria-expanded={editingFeedback} onClick={() => setEditingFeedback(!editingFeedback)}>{t(editingFeedback ? 'gradeFlowDoneFeedback' : 'gradeFlowEditFeedback')}</Button>
        </div>
        {showCredit ? <div className={styles.creditRow}>
          <TextField type="number" min={0} max={100} step={0.5} label={t('teacherUiExtraCreditPoints')} value={extraCredit} onChange={event => setExtraCredit(event.target.value)} />
          <Muted>{t('teacherUiFinalScore')}: {finalScore ?? '—'} / {assignment.max_score}</Muted>
        </div> : <button type="button" className={styles.linkButton} onClick={() => setShowCredit(true)}>{t('gradeFlowAddExtraCredit')}</button>}
        {editingFeedback ? <TextArea label={t('review.feedback')} value={feedback} onChange={e => setFeedback(e.target.value)} /> : feedbackEdit !== undefined && feedbackEdit !== (s.feedback ?? s.ai_feedback ?? '') && <p className={styles.editedNote}>{t('gradeFlowFeedbackEdited')}</p>}
        {staleEdits && <><FormError>{t('grade_rubric_changed')}</FormError><Button variant="secondary" onClick={() => {setScore(undefined);setFeedback(undefined);setExtraCredit(undefined);setEditVersion(assignment.rubric_version);setError(null);}}>{t('gradingResetEdits')}</Button></>}
        <FormError>{error}</FormError>
        {!s.released && !s.canRelease && <label className={styles.override}><input type="checkbox" checked={manualOverride} onChange={event => setManualOverride(event.target.checked)} />{t('gradingManualOverride')}</label>}
        <div className={styles.finalActions}>
          <Button icon={<Check size={18} />} disabled={staleEdits || (!s.canRelease && !manualOverride)} loading={release.isPending} onClick={publish}>{t('mvp.release')}</Button>
        </div>
      </section>
    </div>
  </section>;
}

function BreakdownRow({ label, sub, score, max, text, evidence }: { label: string; sub: string | null; score: number | null; max: number | null; text: string; evidence: string[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const full = score !== null && max !== null && score >= max;
  return <tr>
    <th scope="row"><span className={styles.criterionName}>{label}</span>{sub && <span className={styles.criterionSub}>{sub}</span>}</th>
    <td className={styles.center}><span className={`${styles.scoreChip} ${full ? styles.scoreFull : ''}`}>{score ?? '—'}{max !== null ? ` / ${max}` : ''}</span></td>
    <td>
      <div className={styles.feedbackCell}>
        <div className={open ? undefined : styles.clamp}>{text || '—'}{open && evidence.length > 0 && <ul className={styles.evidence} aria-label={t('gradeFlowEvidence')}>{evidence.map((quote, i) => <li key={i}>“{quote}”</li>)}</ul>}</div>
        {(text.length > 90 || evidence.length > 0) && <button type="button" className={styles.collapse} aria-expanded={open} aria-label={t(open ? 'gradingHide' : 'gradingShow')} onClick={() => setOpen(!open)}>{open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}</button>}
      </div>
    </td>
  </tr>;
}

/** Student work is separate from the editable grading controls. */
export function SubmissionWork({ assignment, submission: s }: { assignment: AssignmentSubmissionsResponse['assignment']; submission: Submission }) {
  const { t } = useI18n();
  const answers = parseAnswers(s.content);
  return <>{assignment.assignment_type === 'upload' ? <Stack gap={3}>
      <h3>{t('teacherUiSubmittedFile')}</h3>
      {s.filename ? <SubmissionPreview id={s.id} filename={s.filename} /> : <Muted>{t('teacherUiNoFileIsAvailableForThisSubmission')}</Muted>}
      {s.content.trim() && <section><h4>{t('teacherUiStudentComment')}</h4><RichText text={s.content} /></section>}
    </Stack> : <Stack gap={3}>
      <h3>{t('teacherUiStudentAnswers')}</h3>
      {assignment.questions.length > 0 ? <ol className={styles.answers}>{assignment.questions.map((q, i) => <li key={i}>
        <strong><MathText text={q.text} /></strong>
        {q.options && <ul className={styles.options}>{q.options.map((option, j) => <li key={j}><MathText text={option} /></li>)}</ul>}
        <p className={styles.studentAnswer}><strong>{t('teacherUiAnswer')}</strong> {answers?.[i]?.trim() || (assignment.questions.length === 1 && !answers ? s.content.trim() : '') || (t('teacherUiNoAnswer'))}</p>
      </li>)}</ol> : <RichText text={s.content || (t('teacherUiNoAnswer'))} />}
      {!answers && assignment.questions.length > 1 && s.content.trim() && <section><h4>{t('teacherUiWrittenResponse')}</h4><RichText text={s.content} /></section>}
    </Stack>}</>;
}
