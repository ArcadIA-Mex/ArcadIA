import { GenerateUploadRubric } from '@/features/assignments/GenerateUploadRubric';
import { RetryGrading } from './RetryGrading';
import { storedGradeErrorKey } from '@/api/errors';
import { FileDrop } from '@/features/files/FileDrop';
import { RubricInterpreter, type RubricPlan } from './RubricInterpreter';
import { post, put } from '@/api/client';
import { SubmissionPreview } from '@/features/work/SubmissionPreview';
import styles from './review.module.css';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { messageForError, teacher } from '@/api';
import type { AssignmentSubmissionsResponse } from '@/api';
import { useI18n } from '@/i18n';
import { parseAnswers } from '@/lib/submission';
import { Badge, Button, Card, CardHeader, EmptyState, FormError, Muted, QueryState, RichText, Stack, Table, TextArea, TextField, useConfirm, useToast, buttonClass } from '@/ui';
import type { Column } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';

type Submission = AssignmentSubmissionsResponse['submissions'][number];

/** Existing API's explicit teacher review-and-release workflow. No invented approval states. */
export function ReviewPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<string[]>([]);
  const confirm = useConfirm();
  const qc = useQueryClient();
  const toast = useToast();
  const publish = useMutation({
    mutationFn: ({submissionIds, rubricVersion}: {submissionIds:string[]; rubricVersion:number}) => post<{published:number}>(`/api/teacher/assignments/${encodeURIComponent(id)}/release-selected`, {submissionIds, rubricVersion}),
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

  return <TeacherFrame surface title={detail.data?.assignment.title ?? t('assign.title')}
    subtitle={detail.data ? `${detail.data.assignment.subject} · ${detail.data.assignment.group_name}` : undefined}
    back={{ to: fromAssessments ? '/docente/calificar' : '/docente/tareas', label: fromAssessments ? t('teacherUiAssessments') : t('review.back'), current: detail.data?.assignment.title ?? t('assign.title') }}>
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
      const students = [...roster.values()].sort((a, b) => a.apellido.localeCompare(b.apellido) || a.nombre.localeCompare(b.nombre));
      const eligible = students.flatMap(({submission:s}) => s?.canRelease ? [s.id] : []);
      const chosen = eligible.filter(id => selection.includes(id));
      const pageCount = Math.ceil(students.length / 10);
      const current = Math.min(page, Math.max(0, pageCount - 1));
      const columns: Column<(typeof students)[number]>[] = [
        { key: 'select', header: t('gradingSelect'), render: ({submission:s,nombre,apellido}) => s && eligible.includes(s.id) ? <input className={styles.gradeCheckbox} type="checkbox" aria-label={`${t('gradingSelect')} ${nombre} ${apellido}`} checked={selection.includes(s.id)} onChange={e => setSelection(e.target.checked ? [...selection,s.id] : selection.filter(id => id !== s.id))}/> : null },
        { key: 'name', header: t('teacherUiStudent'), render: student => <Link to={`?${fromAssessments ? 'from=assessments&' : ''}student=${encodeURIComponent(student.id)}`}>{student.nombre} {student.apellido}</Link> },
        { key: 'stage', header: t('teacherUiStage'), render: student => {
          if (['grade_rubric_changed','Rubric changed. Regrading required.'].includes(student.submission?.grading_error ?? '')) return <Badge tone="warning">{t('gradingNeedsRegrading')}</Badge>;
          const stage = studentStage(student, d.assignment.due_at, d.assignment.assignment_type === 'upload' && !!d.assignment.rubric);
          return <Badge tone={stage === 'returned' ? 'success' : stage === 'pending' || stage === 'late_submission' ? 'warning' : 'info'}>{t(`teacherUiStage_${stage}`)}</Badge>;
        } },
        { key: 'score', header: t('teacherUiScore'), numeric: true, render: ({ submission }) => {
          const proposed = submission && !submission.released && submission.grading_method !== 'manual';
          const score = proposed ? submission.ai_score : submission?.score;
          return score == null ? '—' : `${proposed ? t('gradingAiPrefix') : ''}${score} / ${d.assignment.max_score}`;
        } },
      ];
      const selected = students.find(student => student.id === selectedStudentId);
      const selectedSubmission = selected?.submission;
      return <>
        {d.assignment.instructions?.trim() && <Card>
          <CardHeader title={t('teacherUiInstructions')} />
          <RichText text={d.assignment.instructions} />
        </Card>}
        <Regrade key={`${id}:${d.assignment.rubric_plan}`} id={id} instructions={d.assignment.instructions} upload={d.assignment.assignment_type === 'upload'} rubric={d.assignment.rubric} savedPlan={d.assignment.rubric_plan} max={d.assignment.max_score} />
        {selectedStudentId ? <>
          <p><Link to={`?${fromAssessments ? 'from=assessments' : ''}`}>{t('teacherUiBackToRoster')}</Link></p>
          {!selected ? <EmptyState title={t('teacherUiStudentNotFound')} /> : selectedSubmission
            ? <SubmissionCard key={selectedSubmission.id} assignment={d.assignment} submission={selectedSubmission} />
            : <Card><CardHeader title={`${selected.nombre} ${selected.apellido}`} /><EmptyState title={t('teacherUiNoSubmission')} /></Card>}
        </> : students.length ? <><div className={styles.roster} onClick={event => {
            const target = event.target;
            if (!(target instanceof Element) || target.closest('a, button, input, label')) return;
            target.closest('tbody tr')?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
          }}><Table caption={t('teacherUiRosterCaption')} columns={columns} rows={students.slice(current * 10, current * 10 + 10)} rowKey={student => student.id} emptyText={t('teacherUiNoStudents')} /></div>
          {eligible.length > 0 && <div className={styles.retryPanel}>
            <label><input className={styles.gradeCheckbox} type="checkbox" checked={chosen.length === eligible.length} onChange={e => setSelection(e.target.checked ? eligible : [])}/> {t('gradingSelectAll')}</label>
            <Button loading={publish.isPending} disabled={!chosen.length} onClick={async () => {
              const label = t('gradingReleaseSelected');
              if (await confirm({title:label, message:t('gradingReleaseMessage',{count:chosen.length}), confirmLabel:label})) publish.mutate({submissionIds:chosen, rubricVersion:d.assignment.rubric_version ?? 0});
            }}>{t('gradingRelease')} ({chosen.length})</Button>
          </div>}
          {pageCount > 1 && <nav className={styles.retryPanel}><Button variant="secondary" disabled={!current} onClick={() => setPage(current - 1)}>{t('teacherUiPrevious')}</Button><span>{current + 1} / {pageCount}</span><Button variant="secondary" disabled={current + 1 >= pageCount} onClick={() => setPage(current + 1)}>{t('teacherUiNext')}</Button></nav>}
        </>
          : <EmptyState title={t('teacherUiNoStudents')} />}
      </>;
    }}</QueryState>
  </TeacherFrame>;
}

type RosterStudent = AssignmentSubmissionsResponse['students'][number] & { submission?: Submission };

/** Keep the five displayed stages exclusive; late work is identified by its submission timestamp. */
function studentStage(student: RosterStudent, dueAt: number | null, autoGrading: boolean) {
  if (!student.submission) return dueAt !== null && dueAt * 1000 < Date.now() ? 'late' : 'unsubmitted';
  const s = student.submission;
  if (autoGrading && s.state) return s.state;
  if (dueAt !== null && student.submission.submitted_at > dueAt) return 'late_submission';
  return student.submission.released ? 'returned' : 'pending';
}

function Regrade({ id, rubric, max, savedPlan, upload, instructions }: { id: string; rubric: string | null; max: number; savedPlan?: string | null; upload: boolean; instructions:string }) {
  const [rubricUncertain,setRubricUncertain] = useState(false);
  const [source, setSource] = useState(rubric ?? '');
  const [plan, setPlan] = useState<RubricPlan | null>(() => { try { return savedPlan ? JSON.parse(savedPlan) : null; } catch { return null; } });
  const [editing, setEditing] = useState(upload && !rubric?.trim());
  const [expanded, setExpanded] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const grade = useMutation({
    mutationFn: () => teacher.aiGradeAssignment(id, rubric ?? '', max),
    onSuccess: () => { toast.success(t('review.aiGrade')); void qc.invalidateQueries({ queryKey: ['teacher'] }); },
    onError: err => toast.error(messageForError(err, t('errors.generic'))),
  });
  async function importRubric(file: File) {
    setReading(true); setError('');
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
        reader.onerror = () => reject(new Error(t('teacherUiMassGradingCouldNotReadFile')));
        reader.readAsDataURL(file);
      });
      const result = await teacher.uploadRubric({ filename: file.name, file_data: data });
      setSource(result.text); setPlan(null); setRubricUncertain(!!result.lowConfidence);
    } catch (error) { setError(messageForError(error, t('errors.generic'))); }
    finally { setReading(false); }
  }
  const criterion = (item: RubricPlan['criteria'][number]) => <div key={item.id} className={styles.rubricCriterion}>
    <strong>{item.label}{item.maxPoints === null ? '' : ` · ${item.maxPoints}${plan?.mode === 'weighted' ? '%' : t('gradingPointsSuffix')}`}</strong>
    <p>{item.source}</p>
    {item.levels.length > 0 && <ul>{item.levels.map(level => <li key={level.label}>{level.label}: {level.description}{level.points === null ? '' : ` (${level.points})`}</li>)}</ul>}
  </div>;
  return <Stack gap={3}>
    <Card className={styles.rubricSummary}>
      <CardHeader title={t('teacherUiMassGradingRubric')} action={<Button variant="ghost" size="sm" disabled={reading} onClick={() => { setSource(plan?.source ?? rubric ?? ''); setError(''); setEditing(!editing); }}>{editing ? (t('gradingCancel')) : (t('gradingEdit'))}</Button>} />
      {editing ? <Stack gap={3}>
        <FileDrop label={t('teacherUiMassGradingChooseRubric')} hint={t('teacherUiMassGradingRubricFileHint')} accept=".pdf,.docx,.txt,.png,.jpg,.jpeg" maxBytes={10*1024*1024} maxFiles={1} disabled={reading || grade.isPending} onFiles={files => { if (files[0]) void importRubric(files[0]); }} onReject={setError}/>
        {reading && <p role="status">{t('teacherUiMassGradingReadingRubric')}</p>}
        <TextArea label={t('teacherUiMassGradingCriteria')} value={source} maxLength={30000} disabled={reading} onChange={event => setSource(event.target.value)} />
        {upload && !source.trim() && <GenerateUploadRubric instructions={instructions} maxScore={max} onDraft={source => {setSource(source); setPlan(null); setRubricUncertain(false);}}/>}
        <RubricInterpreter lowConfidence={rubricUncertain} source={source} maxScore={max} value={plan} disabled={reading || grade.isPending} onConfirm={async next => {
          await put(`/api/teacher/assignments/${encodeURIComponent(id)}/rubric-plan`, next);
          setPlan(next); setEditing(false); await qc.invalidateQueries({queryKey:['teacher','assignment-submissions',id],exact:true});
          void qc.invalidateQueries({queryKey:['teacher','grade-status',id]});
        }} />
        <FormError>{error}</FormError>
      </Stack> : plan ? <>
        {!expanded && (plan.criteria[0] ? <><strong>{plan.criteria[0].label}</strong><p className={styles.rubricPreview}>{plan.criteria[0].source}</p></> : <p className={styles.rubricPreview}>{plan.source}</p>)}
        <details className={styles.rubricDetails} onToggle={event => setExpanded(event.currentTarget.open)}><summary>{expanded ? (t('gradingHide')) : t('gradingShow')}</summary>
          {plan.criteria.map(criterion)}
          {plan.criteria.length === 0 && <p>{plan.source}</p>}
          {plan.rules.map(rule => <p key={rule.id}>{rule.condition} · {rule.points}<br />{rule.source}</p>)}
        </details>
      </> : <><p className={styles.rubricPreview}>{rubric}</p><Muted>{t('gradingEditHelp')}</Muted></>}
    </Card>
    {upload && <RetryGrading assignmentId={id} />}
    {upload ? (plan || rubric?.trim()) && <Link className={buttonClass('primary')} to={`/docente/calificar/subir?assignment=${encodeURIComponent(id)}`}>{t('massManageMatching')}</Link>
      : <Button variant="secondary" loading={grade.isPending} disabled={!plan || editing} onClick={() => grade.mutate()}>{t('review.aiGrade')}</Button>}
  </Stack>;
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
  return <Card aria-label={t('review.panelTitle', { name: `${s.nombre} ${s.apellido}` })}><Stack gap={3}>
    <CardHeader title={`${s.nombre} ${s.apellido}`} action={<Badge tone={s.released ? 'success' : 'info'}>{t(s.released ? 'reviewStatus.released' : s.grading_method === 'manual' && s.score != null ? 'reviewStatus.manualDraft' : s.ai_score !== null ? 'reviewStatus.draft' : 'reviewStatus.ungraded')}</Badge>} />
    <div className={styles.workspace}><div className={styles.work}>
    <SubmissionWork assignment={assignment} submission={s} />
    </div><aside className={styles.review}>
    {assignment.assignment_type === 'upload' && !s.released && <RetryGrading assignmentId={assignment.id} submissionId={s.id} />}
    {s.grading_error && <FormError>{t(storedGradeErrorKey(s.grading_error))}</FormError>}
    {assignment.assignment_type === 'upload' && !assignment.rubric && s.ai_score === null && !s.grading_error && <Muted>{t('teacherUiMissingRubric')}</Muted>}
    {!s.released && s.status === 'pending' && assignment.rubric && !s.grading_error && <Muted>{t('teacherUiAiGradingIsQueuedOrInProgress')}</Muted>}
    {s.ai_score !== null && <section className={styles.aiFeedback}><strong>{t('teacherUiAiAssessment')}</strong><Muted>{t('mvp.draft', { score: s.ai_score })}</Muted>{s.ai_feedback && <RichText text={s.ai_feedback} />}</section>}
    <TextField type="number" min={0} max={assignment.max_score} step={1} label={t('mvp.score', { max: assignment.max_score })} value={score} onChange={e => setScore(e.target.value)} />
    <TextField type="number" min={0} max={100} step={0.5} label={t('teacherUiExtraCreditPoints')} value={extraCredit} onChange={event => setExtraCredit(event.target.value)} />
    <Muted>{t('teacherUiFinalScore')}: {score.trim() && Number.isFinite(Number(score)) && Number.isFinite(Number(extraCredit)) ? Number(score) + Number(extraCredit) : '—'} / {assignment.max_score}</Muted>
    <TextArea label={t('review.feedback')} value={feedback} onChange={e => setFeedback(e.target.value)} />
    {staleEdits && <><FormError>{t('grade_rubric_changed')}</FormError><Button variant="secondary" onClick={() => {setScore(undefined);setFeedback(undefined);setExtraCredit(undefined);setEditVersion(assignment.rubric_version);setError(null);}}>{t('gradingResetEdits')}</Button></>}
    <FormError>{error}</FormError>
    {!s.released && !s.canRelease && <label><input type="checkbox" checked={manualOverride} onChange={event => setManualOverride(event.target.checked)} />{t('gradingManualOverride')}</label>}
    <div><Button disabled={staleEdits || (!s.canRelease && !manualOverride)} loading={release.isPending} onClick={publish}>{t('mvp.release')}</Button></div>
    </aside></div>
  </Stack></Card>;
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
        <strong>{q.text}</strong>
        {q.options && <ul className={styles.options}>{q.options.map((option, j) => <li key={j}>{option}</li>)}</ul>}
        <p className={styles.studentAnswer}><strong>{t('teacherUiAnswer')}</strong> {answers?.[i]?.trim() || (assignment.questions.length === 1 && !answers ? s.content.trim() : '') || (t('teacherUiNoAnswer'))}</p>
      </li>)}</ol> : <RichText text={s.content || (t('teacherUiNoAnswer'))} />}
      {!answers && assignment.questions.length > 1 && s.content.trim() && <section><h4>{t('teacherUiWrittenResponse')}</h4><RichText text={s.content} /></section>}
    </Stack>}</>;
}
