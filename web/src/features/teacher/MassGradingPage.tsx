import { GenerateUploadRubric } from '@/features/assignments/GenerateUploadRubric';
import { RetryGrading } from '@/features/assignments/RetryGrading';
import { RubricInterpreter, type RubricPlan } from '@/features/assignments/RubricInterpreter';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { teacher, messageForError } from '@/api';
import { useI18n } from '@/i18n';
import { del, get, post } from '@/api/client';
import { Badge, Button, Card, FormError, Muted, QueryState, Select, Stack, TextArea, TextField, buttonClass } from '@/ui';
import { TeacherFrame } from './TeacherFrame';
import { FileDrop } from '@/features/files/FileDrop';
import { SubmissionPreview } from '@/features/work/SubmissionPreview';
import styles from './massGrading.module.css';
import w from '@/features/assignments/assignmentWizard.module.css';

type Paper = { id:string; filename:string; status:string; error_message:string|null; student_name:string|null; assigned_name?:string };
type Progress = { canUpload:boolean; documents:Paper[]; unassigned:{id:string; nombre:string; apellido:string}[] };
type Upload = { id:string; filename:string; error?:string; done?:boolean };
const readFile = (file:File, readError:string) => new Promise<string>((resolve,reject)=>{
  const reader = new FileReader();
  reader.onload=()=>{const encoded=String(reader.result).split(',')[1];if(encoded)resolve(encoded);else reject(new Error(readError));};
  reader.onerror=()=>reject(new Error(readError));
  reader.readAsDataURL(file);
});

export function MassGradingPage() {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const [params,setParams] = useSearchParams();
  const assignmentId = params.get('assignment');
  const [step, setStep] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [step, assignmentId]);
  const classes = useQuery({queryKey:['teacher','classes'],queryFn:teacher.classes});
  const [classId,setClassId]=useState('');
  const [title,setTitle]=useState('');
  const [rubric,setRubric]=useState('');
  const [rubricPlan, setRubricPlan] = useState<RubricPlan | null>(null);
  const [rubricUncertain,setRubricUncertain] = useState(false);
  const [rubricFilename,setRubricFilename]=useState('');
  const [readingRubric,setReadingRubric]=useState(false);
  const [instructions,setInstructions]=useState('');
  const pendingFiles = useRef(new Map<string,File>());
  const [uploads,setUploads]=useState<Upload[]>([]);
  const [busy,setBusy]=useState(false);
  const [retrying, setRetrying] = useState(false);
  const guard=useRef(false);
  const [error,setError]=useState('');
  const [showSetupError, setShowSetupError] = useState(false);
  const missingTitle = !title.trim();
  const setupError = !classId && missingTitle ? t('teacherUiMassGradingChooseClassAndTitle')
    : !classId ? t('massSelectClass') : missingTitle ? t('massEnterTitle') : '';
  const progress=useQuery({queryKey:['teacher','mass-grading',assignmentId],queryFn:()=>get<Progress>(`/api/teacher/mass-grading/${encodeURIComponent(assignmentId!)}`),enabled:!!assignmentId,refetchInterval:query=>busy||query.state.data?.documents.some(d=>d.status==='pending'||d.status==='grading')?5000:false});
  const matched = progress.data?.documents.filter(p => p.status === 'graded').map(p => [p.id,p.student_name].join(':')).sort().join(',');
  useEffect(() => {
    if (assignmentId && matched !== undefined) {
      void queryClient.invalidateQueries({queryKey:['teacher','grade-status',assignmentId]});
      void queryClient.invalidateQueries({queryKey:['teacher','assignment-submissions',assignmentId]});
    }
  }, [assignmentId, matched, queryClient]);
  async function retryMatching() {
    if (!assignmentId || retrying) return;
    setRetrying(true); setError('');
    try {
      await post(`/api/teacher/mass-grading/${encodeURIComponent(assignmentId)}/retry`, {});
      await progress.refetch();
    } catch (error) { setError(messageForError(error, t('errors.generic'))); }
    finally { setRetrying(false); }
  }
  function addFiles(files:FileList|File[]) {
    const incoming=Array.from(files);
    if (uploads.length+incoming.length+(progress.data?.documents.filter(d=>!uploads.some(u=>u.id===d.id)).length??0)>45) {setError(t('teacherUiMassGradingMaxPapers'));return;}
    if(incoming.some(f=>!f.size||f.size>10*1024*1024||!/\.(pdf|png|jpe?g)$/i.test(f.name))) {setError(t('teacherUiMassGradingFileRules'));return;}
    const additions = incoming.map(file => {
      const id = crypto.randomUUID();
      pendingFiles.current.set(id,file);
      return {id,filename:file.name};
    });
    setError(''); setUploads(old => [...old,...additions]);
  }
  async function importRubric(file: File) {
    setReadingRubric(true); setError('');
    try {
      // Use the same extraction endpoint as the assignment creation rubric panel.
      const result = await teacher.uploadRubric({filename:file.name,file_data:await readFile(file,t('teacherUiMassGradingCouldNotReadFile'))});
      setRubric(result.text); setRubricPlan(null); setRubricUncertain(!!result.lowConfidence); setRubricFilename(result.filename);
    } catch (e) { setError(messageForError(e,t('teacherUiMassGradingCouldNotReadRubric'))); }
    finally { setReadingRubric(false); }
  }
  async function upload() {
    if(guard.current)return;
    if (!assignmentId && setupError) { setShowSetupError(true); setStep(1); return; }
    if(!assignmentId&&!rubric.trim()) {setError(t('teacherUiMassGradingEnterRubric'));return;}
    if (!assignmentId && (!rubricPlan || rubricPlan.source !== rubric.trim())) {setError(t('rubricPlanRequired'));return;}
    if(!uploads.some(u=>!u.done)){setError(t('teacherUiMassGradingChoosePapers'));return;}
    guard.current=true;setBusy(true);setError('');
    try {
      let id=assignmentId;
      if(!id) {
        const created=await teacher.createAssignment({classId,title:title.trim(),rubric:rubric.trim(),rubricPlan,instructions:instructions.trim(),assignmentType:'upload',maxScore:100});
        id=created.id;setParams({assignment:id},{replace:true});
      }
      // Encode and send one file at a time: 45 originals never become 45 base64 strings in memory.
      for(const item of uploads.filter(u=>!u.done)) {
        const file = pendingFiles.current.get(item.id);
        if (!file) continue;
        try {
          await post(`/api/teacher/mass-grading/${encodeURIComponent(id)}/files`,{id:item.id,file:{filename:item.filename,file_data:await readFile(file,t('teacherUiMassGradingCouldNotReadFile'))}});
          pendingFiles.current.delete(item.id);
          setUploads(old=>old.map(u=>u.id===item.id?{...u,done:true,error:undefined}:u));
        } catch(e) {setUploads(old=>old.map(u=>u.id===item.id?{...u,error:messageForError(e,t('teacherUiMassGradingUploadFailed'))}:u));}
      }
      await queryClient.invalidateQueries({ queryKey: ['teacher', 'mass-grading', id] });
    } catch(e){setError(messageForError(e,t('teacherUiMassGradingCouldNotCreate')));}
    finally{guard.current=false;setBusy(false);}
  }
  // Reuse the assignment wizard styling and keep field values when navigating back.
  const steps = [t('teacherUiMassGradingStepConfiguration'), t('teacherUiMassGradingStepContent'), t('teacherUiMassGradingStepReview')];
  const wizardProgress = !assignmentId ? <nav className={w.progress} aria-label={t('teacherUiMassGradingSteps')}>
    <ol>{steps.map((label, index) => <li key={label}>
      <button type="button" disabled={index + 1 > step || busy || readingRubric} aria-current={index + 1 === step ? 'step' : undefined}
        className={index + 1 <= step ? w.activeStep : ''} onClick={() => { setError(''); setStep(index + 1); }}>
        <span>{index + 1}</span>{label}
      </button>
    </li>)}</ol>
  </nav> : undefined;
  return <TeacherFrame surface heroFooter={wizardProgress} title={t('teacherUiMassGraderUpload')} subtitle={t('teacherUiMassGradingSubtitle')} back={{to:'/docente/calificar',label:t('teacherUiAssessments'),current:t('teacherUiMassGraderUpload')}}>
    <div className={`${w.wizard} ${styles.page}`}>
      <header className={styles.progressHeader}>
        <div className={w.stepHeader}>
        <h2 ref={heading} tabIndex={-1}>{assignmentId ? t('teacherUiMassGradingProgress') : step === 1 ? t('teacherUiMassGradingBasicSetup') : step === 2 ? t('teacherUiMassGradingContent') : t('teacherUiMassGradingReviewUpload')}</h2>
        <p>{assignmentId ? t('teacherUiMassGradingProgressDescription') : step === 1 ? t('teacherUiMassGradingBasicDescription') : step === 2 ? t('teacherUiMassGradingContentDescription') : t('teacherUiMassGradingReviewDescription')}</p>
        </div>
        {assignmentId && progress.data?.canUpload && uploads.some(item => !item.done) && <Button className={styles.uploadAction} loading={busy} disabled={!uploads.some(item => !item.done)} onClick={() => void upload()}>{t('massUploadPending')}</Button>}
      </header>
      {!assignmentId && step === 1 && <div className={w.editor}>
        <TextField label={t('teacherUiMassGradingAssignmentTitle')} maxLength={200} required value={title} onChange={e=>setTitle(e.target.value)} disabled={busy}/>
        <QueryState query={classes}>{rows=><Select label={t('teacherUiClass')} value={classId} onChange={e=>setClassId(e.target.value)} options={[{value:'',label:t('teacherUiMassGradingChooseClass')},...rows.map(c=>({value:c.id,label:`${c.subject} · ${c.grade} · ${c.group_name}`}))]} disabled={busy}/>}</QueryState>
        <TextArea label={t('teacherUiMassGradingInstructionsOptional')} placeholder={t('massInstructionsPlaceholder')} maxLength={10000} value={instructions} onChange={e=>setInstructions(e.target.value)} disabled={busy}/>
      </div>}
      {!assignmentId && step === 3 && <>
        <section className={w.overview}><div><h3>{title}</h3><p>{classes.data?.find(c=>c.id===classId)?.subject}</p><p>{t('teacherUiMassGradingPaperPoints', { count: uploads.length })}</p></div></section>
        {instructions && <section className={w.reviewQuestions}><h3>{t('teacherUiMassGradingInstructions')}</h3><p>{instructions}</p></section>}
      <div className={w.rubric}>
        <h3>{t('teacherUiMassGradingRubric')}</h3>
        <Muted>{t('teacherUiMassGradingRubricDescription')}</Muted>
        <FileDrop label={t('teacherUiMassGradingChooseRubric')} hint={t('teacherUiMassGradingRubricFileHint')}
          accept=".pdf,.docx,.txt,.png,.jpg,.jpeg" maxBytes={10*1024*1024} maxFiles={1}
          disabled={busy || readingRubric} onFiles={files=>{if(files[0])void importRubric(files[0]);}} onReject={setError}/>
        {!rubric.trim() && <GenerateUploadRubric manual disabled={busy || readingRubric} instructions={instructions} maxScore={100} onDraft={source => {setRubric(source); setRubricPlan(null); setRubricUncertain(false);}}/>}
        {readingRubric && <p role="status">{t('teacherUiMassGradingReadingRubric')}</p>}
        {rubricFilename && <div className={styles.uploadedRubric}>
          <Muted>{rubricFilename}</Muted>
          <button type="button" className={styles.removeRubric} aria-label={locale === 'es' ? 'Quitar rúbrica' : 'Remove rubric'} title={locale === 'es' ? 'Quitar rúbrica' : 'Remove rubric'} disabled={busy || readingRubric} onClick={() => { setRubric(''); setRubricFilename(''); setRubricUncertain(false); setRubricPlan(null); setError(''); }}><X size={15} aria-hidden="true" /></button>
        </div>}
        <TextArea label={t('teacherUiMassGradingCriteria')} rows={6} required maxLength={30000} value={rubric} onChange={e=>setRubric(e.target.value)} disabled={busy || readingRubric}/>
        <RubricInterpreter lowConfidence={rubricUncertain} source={rubric} maxScore={100} value={rubricPlan} onInterpret={() => setRubricPlan(null)} onConfirm={setRubricPlan} disabled={busy || readingRubric} />
      </div>
      </>}
      {assignmentId && progress.data?.canUpload === false && <Link className={buttonClass('primary')} to={`/docente/tareas/${encodeURIComponent(assignmentId)}`}>{locale === 'es' ? 'Configurar rúbrica' : 'Set up grading rubric'}</Link>}
      {((assignmentId && progress.data?.canUpload) || (!assignmentId && step === 2)) && <>
      <div className={styles.dropZone}><FileDrop label={t('teacherUiMassGradingChooseFiles')} hint={t('teacherUiMassGradingFileHint')}
        accept=".pdf,.png,.jpg,.jpeg" maxBytes={10*1024*1024} multiple disabled={busy} onFiles={addFiles} onReject={setError}/></div>
      {!!uploads.length&&<PaginatedSection items={uploads} label={t('teacherUiMassGradingUploadList')}>{visible => <ul className={styles.files}>{visible.map(u=><li key={u.id}><span>{u.filename}</span><span>{u.done?t('teacherUiMassGradingUploaded'):u.error??t('teacherUiMassGradingReady')}</span>{!busy&&!u.done&&<button type="button" className={styles.removeRubric} aria-label={`${t('teacherUiMassGradingRemove')} ${u.filename}`} title={t('teacherUiMassGradingRemove')} onClick={()=>{pendingFiles.current.delete(u.id);setUploads(old=>old.filter(x=>x.id!==u.id));}}><X size={15} aria-hidden="true" /></button>}</li>)}</ul>}</PaginatedSection>}
      </>}
      <FormError>{step === 1 && showSetupError && setupError ? setupError : error}</FormError>
      {!assignmentId && <div className={w.navigation}>
        {!assignmentId && step > 1 && <Button variant="secondary" disabled={busy || readingRubric} onClick={()=>{setError('');setStep(step-1);}}>{t('teacherUiMassGradingBack')}</Button>}
        {!assignmentId && step < 3 ? <Button className={w.next} disabled={readingRubric} onClick={()=>{
          if (step === 1 && setupError) { setShowSetupError(true); return; }
          setShowSetupError(false);
          if(step === 2 && !uploads.length) {setError(t('teacherUiMassGradingChoosePapers'));return;}
          setError('');setStep(step+1);
        }}>{t('teacherUiMassGradingContinue')}</Button> : <Button className={w.next} loading={busy} onClick={()=>void upload()}>{assignmentId?t('teacherUiMassGradingRetryUpload'):t('teacherUiMassGraderUpload')}</Button>}</div>}
      {assignmentId&&<><aside className={styles.notice}><p>{t('teacherUiMassGradingBackgroundNote')}</p>
        <Link className={buttonClass('secondary')} to={`/docente/tareas/${encodeURIComponent(assignmentId)}?from=assessments`}>{t('teacherUiMassGradingReviewAssignments')}</Link></aside>
        <QueryState query={progress}>{data=><>
<RetryGrading assignmentId={assignmentId!} />
<div className={styles.progressHeader}>          <h2 className={styles.sectionTitle}>{t('teacherUiMassGradingProcessing', { assigned: data.documents.filter(d=>d.status==='graded').length, total: data.documents.length })}</h2>{data.documents.some(paper => paper.status === 'error') && <Button variant="secondary" loading={retrying} onClick={() => void retryMatching()}>{t('massRetryMatching')}</Button>}</div>
          <PaginatedSection key={assignmentId} items={data.documents} label={t('teacherUiMassGradingPaperList')}>
            {visible => <div className={styles.paperList}>{visible.map(p => <PaperRow key={p.id} paper={p} onRemove={() => setUploads(items => items.filter(item => item.id !== p.id))} students={data.unassigned} refresh={() => void progress.refetch()}/>)}</div>}
          </PaginatedSection>
          <Card className={styles.unassignedCard} aria-labelledby="unassigned-students-title">
            <header className={styles.unassignedHeader}>
              <h2 id="unassigned-students-title">{t('teacherUiMassGradingUnassignedStudents', { count: data.unassigned.length })}</h2>
              <p>{t('teacherUiMassGradingUnassignedDescription')}</p>
            </header>
            {data.unassigned.length ? (
              <PaginatedSection items={data.unassigned} label={t('teacherUiMassGradingStudentList')}>{visible => <ul className={styles.studentList}>
                {visible.map(student => (
                  <li key={student.id}>{student.nombre} {student.apellido}</li>
                ))}
              </ul>}</PaginatedSection>
            ) : <p className={styles.allAssigned}>{t('teacherUiMassGradingEveryStudentAssigned')}</p>}
          </Card>
        </>}</QueryState>
      </>}
    </div>
  </TeacherFrame>;
}
function PaperRow({paper,students,refresh,onRemove}:{onRemove:()=>void;paper:Paper;students:Progress['unassigned'];refresh:()=>void}) {
  const { t } = useI18n();
  const [picked, setStudentId] = useState<string | null>(null);
  const suggestion = paper.error_message?.startsWith('suggested:') ? paper.error_message.slice(10) : '';
  const reason = paper.error_message;
  const action = reason === 'mass_unreadable' || reason === 'mass_provider_retry' || reason === 'mass_duplicate' ? reason : reason?.startsWith('suggested:') || reason === 'mass_name_uncertain' ? 'mass_name_uncertain' : 'teacherUiMassGradingProcessingError';
  const manualMatch = action !== 'mass_unreadable' && action !== 'mass_provider_retry';
  const studentId = picked ?? (students.some(student => student.id === suggestion) ? suggestion : '');
  const [correcting,setCorrecting] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  async function matchStudent(undo = false) {
    setBusy(true);
    setError('');
    try {
      await post(`/api/teacher/mass-grading/papers/${encodeURIComponent(paper.id)}/${undo ? 'unmatch' : 'match'}`, { studentId });
      setCorrecting(false); setStudentId(null);
      refresh();
    } catch (error) {
      setError(messageForError(error, t('teacherUiMassGradingMatchingFailed')));
    } finally {
      setBusy(false);
    }
  }

  return <Card className={styles.paperCard}><Stack gap={3}><strong>{paper.filename}</strong>{paper.assigned_name&&<span>{paper.assigned_name}</span>}<Badge tone={paper.status === 'error' ? 'warning' : paper.status === 'graded' ? 'success' : 'info'}>{paper.status==='graded'?t('teacherUiMassGradingAssigned'):paper.status==='error'?t('teacherUiMassGradingNeedsReview'):paper.status==='grading'?t('teacherUiMassGradingReadingAndGrading'):t('teacherUiMassGradingQueued')}</Badge>
    {(paper.status === 'pending' || paper.status === 'error') && <Button variant="ghost" loading={busy} onClick={async () => {
      setBusy(true); setError('');
      try { await del(`/api/teacher/mass-grading/papers/${encodeURIComponent(paper.id)}`); onRemove(); refresh(); }
      catch (error) { setError(messageForError(error,t('teacherUiMassGradingMatchingFailed'))); }
      finally { setBusy(false); }
    }}>{t('massRemovePaper')}</Button>}
    <FormError>{error}</FormError>
    {paper.error_message&&<p>{t(action)}</p>}
    <Button variant="secondary" aria-expanded={previewOpen} onClick={() => setPreviewOpen(!previewOpen)}>{t(previewOpen ? 'massHidePaper' : 'massViewPaper')}</Button>
    {previewOpen && <SubmissionPreview id={paper.id} filename={paper.filename} matchingPaper />}
    {paper.status==='graded' && <Button variant="ghost" onClick={() => setCorrecting(!correcting)}>{t('massCorrectMatch')}</Button>}
    {correcting && <Button variant="secondary" loading={busy} onClick={() => void matchStudent(true)}>{t('massUndoMatch')}</Button>}
    {((paper.status==='error' && manualMatch) || correcting)&&<>
      <Select label={t('teacherUiMassGradingMatchStudent')} value={studentId} onChange={e=>setStudentId(e.target.value)} options={[{value:'',label:t('teacherUiMassGradingChooseUnassignedStudent')},...students.map(s=>({value:s.id,label:`${s.nombre} ${s.apellido}`}))]}/>
      <Button disabled={!studentId} loading={busy} onClick={() => void matchStudent()}>{t('teacherUiMassGradingAssignQueue')}</Button>
      <FormError>{error}</FormError></>}
  </Stack></Card>;
}

function PaginatedSection<T>({ items, label, children }: {
  items: T[];
  label: string;
  children: (visible: T[]) => ReactNode;
}) {
  const { t } = useI18n();
  const [page, setPage] = useState(0);
  const pageSize = 5;
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages - 1);
  return <section className={styles.paginated} aria-label={label}>
    {children(items.slice(current * pageSize, (current + 1) * pageSize))}
    {items.length > pageSize && <nav className={styles.pagination} aria-label={label}>
      <span aria-live="polite">{t('teacherUiMassGradingPageCount', { page: current + 1, pages, total: items.length })}</span>
      <div>
        <Button variant="secondary" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>{t('teacherUiPrevious')}</Button>
        <Button variant="secondary" size="sm" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>{t('teacherUiNext')}</Button>
      </div>
    </nav>}
  </section>;
}
