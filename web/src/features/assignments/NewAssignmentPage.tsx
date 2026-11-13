import { GenerateUploadRubric } from '@/features/assignments/GenerateUploadRubric';
import { RubricInterpreter, type RubricPlan } from './RubricInterpreter';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, FolderOpen, Pencil, Plus, Printer, Sparkles, X } from 'lucide-react';
import type { AssignmentDraftContent, AssignmentType, GeneratedQuestion, GenerateAssignmentData, QuestionSource, QuestionType } from '@/api';
import { messageForError, teacher } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import { endOfDaySeconds } from '@/lib/time';
import { useAuth } from '@/auth';
import { assignmentQuestionsToPdf, openExamPrintWindow, todayMX } from '@/lib/exportPdf';
import { Button, Checkbox, EmptyState, FormError, MathText, Muted, QueryState, Select, TextArea, TextField, buttonClass, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { FileDrop } from '@/features/files/FileDrop';
import { readFileAsBase64 } from '@/features/files/readFileAsBase64';
import { dueDay, publishedPath, useAssessmentDraft, usePrefillOnce } from '@/features/drafts/useAssessmentDraft';
import { withoutOwnNumber } from '@/features/drafts/questionText';
import styles from './assignments.module.css';
import w from './assignmentWizard.module.css';
import type { SelectedUnit } from './CurriculumPicker';
import { CurriculumPicker } from './CurriculumPicker';
import { QuestionEditor } from './QuestionEditor';

const GENERATABLE_QUESTION_TYPES: QuestionType[] = ['open', 'short', 'mcq', 'true_false', 'fill_blank'];

interface Draft {
  classId: string;
  unitId: string | null;
  fuentes: QuestionSource[];
  type: AssignmentType;
  title: string;
  instructions: string;
  maxScore: string;
  due: string;
  questions: GeneratedQuestion[];
}

/** The wizard's state as draft content, for "Guardar borrador". */
function draftContent(d: Draft, rubric: string, generation: AssignmentDraftContent['generation']): AssignmentDraftContent {
  return {
    version: 1,
    title: d.title,
    instructions: d.instructions,
    assignmentType: d.type,
    maxScore: Math.min(100, Math.max(1, Number(d.maxScore) || 100)),
    dueAt: d.due ? endOfDaySeconds(d.due) : null,
    unitId: d.unitId,
    questions: d.questions.map(q => ({
      type: q.type, text: q.text, points: Math.min(100, Math.max(0, Number(q.points) || 0)),
      ...(q.options ? { options: q.options } : {}), ...(q.answer !== undefined ? { answer: q.answer } : {}), ...(q.fuentes ? { fuentes: q.fuentes } : {}),
    })),
    fuentes: d.fuentes,
    ...(rubric.trim() ? { rubric } : {}),
    ...(generation ? { generation } : {}),
  };
}

export function NewAssignmentPage() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const [classId, setClassId] = useState<string | null>(() => params.get('classId'));
  const [unit, setUnit] = useState<SelectedUnit | null>(null);
  const [prompt, setPrompt] = useState('');
  const [questionCount, setQuestionCount] = useState('5');
  const [questionTypes, setQuestionTypes] = useState<QuestionType[]>(['open']);
  const [promptError, setPromptError] = useState<string>();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [rubric, setRubric] = useState('');
  const [rubricPlan, setRubricPlan] = useState<RubricPlan | null>(null);
  const [rubricUncertain,setRubricUncertain] = useState(false);
  const [rubricFilename, setRubricFilename] = useState('');
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'ai' | 'manual' | 'file'>(() => params.get('type') === 'upload' ? 'file' : 'ai');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [step]);

  // ?draft= opens a saved draft (for example one the assistant created) at the review step.
  const saved = useAssessmentDraft(params.get('draft'));
  const draftFileIds = saved.draft?.status === 'draft' ? saved.draft.content.generation?.fileIds ?? [] : [];
  const [draftProblem, setDraftProblem] = useState<'drafts.classUnavailable' | 'drafts.wrongKind' | null>(null);
  usePrefillOnce(saved.draft, !!classes.data, loaded => {
    if (loaded.kind !== 'tarea' && loaded.kind !== 'asignacion') return setDraftProblem('drafts.wrongKind');
    if (loaded.status !== 'draft') return;
    // Never fall back to another class: a draft for a class that is gone must be fixed by the teacher.
    if (!classes.data!.some(c => c.id === loaded.classId)) return setDraftProblem('drafts.classUnavailable');
    const content = loaded.content as AssignmentDraftContent;
    setClassId(loaded.classId);
    setTitle(content.title);
    setMode(content.assignmentType === 'upload' ? 'file' : 'ai');
    setRubric(content.rubric ?? '');
    setDraft({
      classId: loaded.classId, unitId: content.unitId, fuentes: content.fuentes as QuestionSource[], type: content.assignmentType,
      title: content.title, instructions: content.instructions, maxScore: String(content.maxScore), due: dueDay(content.dueAt),
      questions: (content.questions as GeneratedQuestion[]).map((q, i) => ({ ...q, text: withoutOwnNumber(q.text, i + 1) })),
    });
    setStep(3);
  });

  const activeClassId = classes.data?.find(c => c.id === classId)?.id ?? classes.data?.[0]?.id ?? null;
  const from = params.get('from');
  const parentPath = from === 'assistant' ? '/docente/ia' : from === 'activity' ? '/docente/actividades/nueva' : from === 'assessments' ? '/docente/calificar' : from === 'class' && activeClassId ? `/docente/clases/${encodeURIComponent(activeClassId)}` : '/docente/tareas';
  const parentLabel = from === 'assistant' ? t('drafts.parentAssistant') : from === 'activity' ? t('assignWizard.parentActivity') : from === 'assessments' ? t('assignWizard.parentAssessments') : from === 'class' ? t('tclass.studentBack') : t('assign.title');

  const generate = useMutation({
    mutationFn: (data: GenerateAssignmentData) => teacher.generateAssignment(data),
    onSuccess: (r, data) => {
      setDraft(previous => ({
        ...previous,
        classId: data.classId!,
        unitId: r.unitId,
        fuentes: r.fuentes,
        type: r.assignmentType,
        title: title.trim(),
        instructions: r.instructions,
        maxScore: String(r.suggestedMaxScore),
        due: previous?.due ?? '',
        questions: r.questions,
      }));
      toast.success(t('assign.generated'));
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const uploadRubric = useMutation({
    mutationFn: async (file: File) => {
      if (!file.size || file.size > 10 * 1024 * 1024) throw new Error(t('assignWizard.fileSize'));
      const fileData = await readFileAsBase64(file, t('teacherUiMassGradingCouldNotReadFile'));
      return teacher.uploadRubric({filename:file.name, file_data:fileData});
    },
    onSuccess: result => {setRubric(result.text); setRubricPlan(null); setRubricUncertain(!!result.lowConfidence); setRubricFilename(result.filename);},
  });

  const publish = useMutation({
    mutationFn: (d: Draft) =>
      teacher.createAssignment({
        classId: d.classId,
        rubric: rubric.trim() || undefined,
        rubricPlan: rubric.trim() ? rubricPlan : undefined,
        unitId: d.unitId ?? undefined,
        fuentes: d.fuentes,
        title: d.title.trim() || undefined,
        instructions: d.instructions.trim(),
        assignmentType: d.type,
        dueAt: d.due ? endOfDaySeconds(d.due) : undefined,
        maxScore: Number(d.maxScore),
        draftId: saved.editable ? saved.draftId ?? undefined : undefined,
        questions:
          d.type === 'qa'
            ? d.questions
                .filter((q) => q.text.trim())
                .map((q) => ({ text: q.text.trim(), points: q.points, type: q.type, options: q.options, answer: q.answer, fuentes: q.fuentes }))
            : undefined,
      }),
    onSuccess: (res) => {
      toast.success(t('assign.published'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'assignments'] });
      void qc.invalidateQueries({ queryKey: ['teacher', 'drafts'] });
      if (saved.draftId) void qc.invalidateQueries({ queryKey: ['teacher', 'draft', saved.draftId] });
      navigate(`/docente/tareas/${res.id}${from === 'assessments' ? '?from=assessments' : ''}`);
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  function onGenerate() {
    if (!activeClassId) return;
    if (!prompt.trim()) return setPromptError(t('assign.promptRequired'));
    setPromptError(undefined);
    const count = Number(questionCount);
    if (!Number.isInteger(count) || count < 1 || count > 40) return setPromptError(t('assignWizard.questionCountRange'));
    // A draft grounded on the teacher's files regenerates from the same files.
    generate.mutate({ prompt: prompt.trim(), classId: activeClassId!, tocItemId: unit?.tocItemId, questionCount: count, questionTypes, ...(draftFileIds.length ? { fileIds: draftFileIds } : {}) });
  }

  function validateContent(includeSettings = false) {
    if (!draft) return false;
    if (includeSettings && (draft.type === 'upload' || rubric.trim()) && (!rubricPlan || rubricPlan.source !== rubric.trim() || rubricPlan.maxScore !== Number(draft.maxScore))) return setFormError(t('assignWizard.confirmRubric'));
    const valid = draft.questions.filter((q) => q.text.trim());
    const max = Number(draft.maxScore);
    if (draft.type !== 'upload' && !draft.instructions.trim()) return setFormError(t('assign.instructionsRequired'));
    if (draft.type === 'qa' && (valid.length === 0 || valid.length !== draft.questions.length)) return setFormError(t('assign.questionsRequired'));
    if (includeSettings && (!Number.isFinite(max) || max < 1 || max > 100)) return setFormError(t('assign.scoreInvalid'));
    if (draft.type === 'qa' && valid.some((q) => q.type === 'mcq' && (!q.answer || (q.options ?? []).length < 2 || !(q.options ?? []).includes(q.answer) || (q.options ?? []).some((o) => !o.trim())))) {
      return setFormError(t('assign.optionsInvalid'));
    }
    setFormError(null);
    return true;
  }

  function onPublish() {
    if (!busy && step === 3 && draft && validateContent(true)) publish.mutate(draft);
  }

  function saveDraft() {
    if (!draft || !saved.draft) return;
    saved.save.mutate({ content: draftContent(draft, rubric, saved.draft.content.generation), classId: draft.classId }, {
      onSuccess: () => toast.success(t('drafts.saved')),
      onError: err => toast.error(messageForError(err, t('errors.generic'))),
    });
  }

  function continueSetup() {
    if (!title.trim()) return setFormError(t('assignWizard.enterTitle'));
    if (!activeClassId) return;
    setDraft(previous => previous ? { ...previous, title: title.trim(), classId: activeClassId } : {
      classId: activeClassId, unitId: null, fuentes: [], type: mode === 'file' ? 'upload' : 'qa',
      title: title.trim(), instructions: '', maxScore: '100', due: '', questions: [],
    });
    setFormError(null);
    setStep(2);
  }

  function changeMode(next: 'ai' | 'manual' | 'file') {
    setMode(next);
    setDraft(previous => previous ? { ...previous, type: next === 'file' ? 'upload' : 'qa' } : previous);
    setFormError(null);
  }

  const update = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const setQuestion = (i: number, q: GeneratedQuestion) =>
    setDraft((d) => (d ? { ...d, questions: d.questions.map((x, j) => (j === i ? q : x)) } : d));
  const move = (i: number, delta: -1 | 1) =>
    setDraft((d) => {
      if (!d) return d;
      const qs = [...d.questions];
      const [q] = qs.splice(i, 1);
      qs.splice(i + delta, 0, q!);
      return { ...d, questions: qs };
    });
  const pointsTotal = draft?.questions.reduce((s, q) => s + (q.points || 0), 0) ?? 0;

  function exportDraft() {
    if (!draft) return;
    const result = openExamPrintWindow({
      locale,
      docType: t('assignWizard.docType'),
      schoolName: user?.schoolName ?? '',
      teacherName: user ? `${user.nombre} ${user.apellido}` : '',
      subject: activeClass?.subject ?? '',
      grade: activeClass ? t(gradeKey(activeClass.grade)) : '',
      group: activeClass?.group_name ?? '',
      date: todayMX(locale),
      title: draft.title,
      instructions: draft.instructions,
      questions: assignmentQuestionsToPdf(draft.questions.map(question => ({ ...question, points: question.points ?? 10 }))),
      showAnswerKey: false,
      showPoints: true,
      teacherNotes: rubric.trim() || undefined,
    });
    if (result === 'blocked') toast.error(t('assignWizard.popupsBlocked'));
    if (result === 'empty') toast.error(t('assignWizard.exportEmpty'));
  }

  const steps = [t('assignWizard.stepConfiguration'), t('assignWizard.stepContent'), t('assignWizard.stepReview')];
  const activeClass = classes.data?.find(item => item.id === activeClassId);
  const classLabel = activeClass ? t('assign.classOption', { grade: t(gradeKey(activeClass.grade)), group: activeClass.group_name, subject: activeClass.subject }) : '';
  const busy = generate.isPending || publish.isPending || uploadRubric.isPending || saved.save.isPending;
  const draftNotice = !saved.draftId ? null
    : saved.query.isPending ? <p role="status">{t('drafts.loading')}</p>
    : saved.query.isError ? <EmptyState title={t('drafts.unavailableTitle')} text={messageForError(saved.query.error, t('errors.generic'))} />
    : saved.draft?.published ? <EmptyState title={t('drafts.publishedTitle')} text={t('drafts.publishedText')}
        action={<Link className={buttonClass('primary')} to={publishedPath(saved.draft.published)}>{t('drafts.openPublished')}</Link>} />
    : draftProblem ? <EmptyState title={t('drafts.unavailableTitle')} text={t(draftProblem)} />
    : null;
  const progress = <nav className={w.progress} aria-label={t('assignWizard.steps')}>
    <ol>{steps.map((label, index) => <li key={label}>
      <button type="button" disabled={index + 1 > step || busy} aria-current={index + 1 === step ? 'step' : undefined}
        className={index + 1 <= step ? w.activeStep : ''} onClick={() => { setFormError(null); setStep(index + 1); }}>
        <span>{index + 1 < step ? <Check size={24} aria-hidden="true" /> : index + 1}</span>{label}
      </button>
    </li>)}</ol>
  </nav>;

  return <TeacherFrame title={t('assign.newTitle')} subtitle={t('assign.newSubtitle')} surface heroFooter={progress}
    back={{ to: parentPath, label: parentLabel, current: t('assign.newTitle') }}>
    <QueryState query={classes}>{list => !list.length ? <EmptyState title={t('home.teacher.noClasses')} text={t('home.teacher.noClassesText')} /> :
      draftNotice ?? <div className={w.wizard}>
        <header className={w.stepHeader}>
          <h2 ref={heading} tabIndex={-1}>{step === 1 ? t('assignWizard.basicSetup') : step === 2 ? t('assignWizard.content') : t('assignWizard.preview')}</h2>
          <p>{step === 1 ? t('assignWizard.basicDescription') : step === 2 ? t('assignWizard.contentDescription') : t('assignWizard.previewDescription')}</p>
          {saved.draft?.origin === 'assistant' && <Muted>{t('drafts.fromAssistant')}</Muted>}
          {!!draftFileIds.length && <Muted>{t('drafts.fromFiles')}</Muted>}
        </header>

        {step === 1 && <div className={styles.step}>
          <TextField label={t('assign.fieldTitle')} value={title} maxLength={100} required hint={`${title.length}/100`} onChange={event => { setTitle(event.target.value); setFormError(null); }} />
          <Select label={t('assign.class')} value={activeClassId ?? ''} onChange={event => { setClassId(event.target.value); setUnit(null); setDraft(null); }}
            options={list.map(c => ({value:c.id, label:t('assign.classOption', {grade:t(gradeKey(c.grade)), group:c.group_name, subject:c.subject})}))} />
          {activeClassId && <CurriculumPicker key={activeClassId} classId={activeClassId} value={unit} onChange={next => { setUnit(next); if (next?.tocItemId !== unit?.tocItemId) setDraft(null); }} />}
        </div>}

        {step === 2 && draft && <div className={styles.step}>
          <div className={w.modes} role="group" aria-label={t('assignWizard.createContent')}>
            <button type="button" aria-pressed={mode === 'ai'} disabled={busy} onClick={() => changeMode('ai')}>{t('assignWizard.modeAi')}</button>
            <button type="button" aria-pressed={mode === 'manual'} disabled={busy} onClick={() => changeMode('manual')}>{t('assignWizard.modeManual')}</button>
            <button type="button" aria-pressed={mode === 'file'} disabled={busy} onClick={() => changeMode('file')}>{t('assignWizard.modeFile')}</button>
          </div>
          {mode === 'ai' && <fieldset className={w.generator} disabled={busy}>
            <TextArea label={t('assign.prompt')} placeholder={t('assign.promptPh')} rows={3} value={prompt} error={promptError} onChange={event => setPrompt(event.target.value)} />
            <div className={w.generationOptions}>
              <TextField label={t('assignWizard.questionCount')} type="number" min={1} max={40} value={questionCount} onChange={event => setQuestionCount(event.target.value)} />
              <fieldset className={styles.typeOptions}>
                <legend>{t('assignWizard.questionTypes')}</legend>
                <div className={styles.typeOptionsList}>{GENERATABLE_QUESTION_TYPES.map(type => {
                  const selected = questionTypes.includes(type);
                  return <Checkbox key={type} label={t(`questionTypes.${type}`)} checked={selected} disabled={selected && questionTypes.length === 1}
                    onChange={() => setQuestionTypes(current => selected ? current.filter(item => item !== type) : [...current, type])} />;
                })}</div>
              </fieldset>
            </div>
            <div className={w.generateAction}><Button icon={<Sparkles size={16} />} loading={generate.isPending} onClick={onGenerate}>{generate.isPending ? t('assign.generating') : t('assignWizard.generateQuestions')}</Button></div>
          </fieldset>}
          {mode === 'file' && <Muted>{t('assignWizard.fileModeHelp')}</Muted>}
          <fieldset className={w.editor} disabled={busy}>
            <TextArea label={t('assign.instructions')} rows={3} value={draft.instructions} onChange={event => update({instructions:event.target.value})} />
            {draft.type === 'qa' && <>
              <h3>{t('assignWizard.questionPreview')} ({draft.questions.length})</h3>
              <Muted>{t('screens.wizard.checkKeys')}</Muted>
              <ol className={w.previewList}>{draft.questions.map((question, i) => <li key={i}>
                <QuestionPreview question={question} index={i}>
                  <ol className={styles.questions}><QuestionEditor index={i} total={draft.questions.length} question={question} onChange={next => setQuestion(i, next)}
                    onRemove={() => update({questions:draft.questions.filter((_, j) => j !== i)})} onMove={delta => move(i, delta)}
                    answerKey={['mcq','true_false','fill_blank'].includes(question.type) ? <p className={styles.answerKey} data-missing={!question.answer?.trim() || undefined}>{question.answer?.trim() ? t('screens.wizard.answerKey', {answer:question.answer}) : t('screens.wizard.answerMissing')}</p> : undefined} /></ol>
                </QuestionPreview>
              </li>)}</ol>
              <div><Button variant="secondary" icon={<Plus size={16} />} onClick={() => update({questions:[...draft.questions, {text:'', points:10, type:'open'}]})}>{t('assign.addQuestion')}</Button></div>
            </>}
          </fieldset>
        </div>}

        {step === 3 && draft && <div className={styles.step}>
          <section className={w.overview}>
            <span className={w.folder}><FolderOpen size={36} aria-hidden="true" /></span>
            <div><h3>{draft.title}</h3><p>{classLabel}</p>{unit && <p>{t('assign.unit')}: {unit.title}</p>}</div>
            <Button variant="secondary" icon={<Pencil size={16} />} disabled={busy} onClick={() => setStep(1)}>{t('assignWizard.edit')}</Button>
          </section>
          <fieldset className={w.editor} disabled={busy}>
            <TextArea label={t('assign.instructions')} rows={3} value={draft.instructions} onChange={event => update({instructions:event.target.value})} />
            {draft.type === 'qa' && <section className={w.reviewQuestions}>
              <h3>{t('assign.questions')}</h3>
              <ol>{draft.questions.map((question, i) => <li key={i}><p><MathText text={question.text} /></p>{question.options && <ul>{question.options.map((option, j) => <li key={j}><MathText text={option} /></li>)}</ul>}<Muted>{t(`questionTypes.${question.type}`)} · {question.points} pts</Muted></li>)}</ol>
              <Button variant="secondary" onClick={() => setStep(2)}>{t('assignWizard.editQuestions')}</Button>
            </section>}
            <section className={w.rubric}>
              <h3>{t('screens.wizard.rubricTitle')}</h3>
              <Muted>{t('screens.wizard.rubricText')}</Muted>
              <FileDrop
                label={t('assignWizard.chooseRubric')}
                hint="PDF, DOCX, TXT, PNG, JPEG · 10 MB"
                accept=".pdf,.docx,.txt,.png,.jpg,.jpeg"
                maxBytes={10 * 1024 * 1024}
                maxFiles={1}
                disabled={busy}
                onFiles={files => { if (files[0]) { setFormError(null); uploadRubric.mutate(files[0]); } }}
                onReject={setFormError}
              />
              {uploadRubric.isPending && <p role="status">{t('assignWizard.readingRubric')}</p>}
              {uploadRubric.error && <FormError>{messageForError(uploadRubric.error, t('errors.generic'))}</FormError>}
              {rubricFilename && <div className={styles.uploadedRubric}>
                <Muted>{rubricFilename}</Muted>
                <button type="button" className={styles.removeRubric} aria-label={t('massRemoveRubric')} title={t('massRemoveRubric')} disabled={busy} onClick={() => { setRubric(''); setRubricFilename(''); setRubricUncertain(false); setRubricPlan(null); setFormError(null); }}><X size={15} aria-hidden="true" /></button>
              </div>}
              {draft.type === 'qa' && <Button variant="secondary" disabled={busy || draft.questions.length === 0} onClick={() => setRubric(draft.questions.map((question, index) => t('screens.wizard.rubricLine', {n:index + 1, text:question.text, points:question.points})).join('\n'))}>{t('screens.wizard.rubricFromQuestions')}</Button>}
              <TextArea label={t('screens.wizard.rubricLabel')} rows={6} maxLength={30000} value={rubric} onChange={event => setRubric(event.target.value)} />
              {draft.type === 'upload' && !rubric.trim() && <GenerateUploadRubric instructions={draft.instructions} maxScore={Number(draft.maxScore)} onDraft={source => {setRubric(source); setRubricPlan(null); setRubricUncertain(false);}}/>}
        <RubricInterpreter lowConfidence={rubricUncertain} source={rubric} maxScore={Number(draft.maxScore)} value={rubricPlan} onInterpret={() => setRubricPlan(null)} onConfirm={setRubricPlan} disabled={busy} />
            </section>
            <div className={w.delivery}>
              <h3>{t('assignWizard.submissionSettings')}</h3>
              <div className={styles.fields}>
                <TextField label={t('assign.dueDate')} type="date" value={draft.due} onChange={event => update({due:event.target.value})} />
                <TextField label={t('assign.maxScore')} type="number" min={1} max={100} value={draft.maxScore} onChange={event => update({maxScore:event.target.value})} />
              </div>
              {draft.type === 'qa' && <Muted>{t('assign.pointsTotal', {total:pointsTotal, max:draft.maxScore || '—'})}</Muted>}
            </div>
          </fieldset>
        </div>}
        <FormError>{formError}</FormError>
        <footer className={w.navigation}>
          {step > 1 && <Button variant="secondary" disabled={busy} onClick={() => {setFormError(null); setStep(step - 1);}}>{t('assignWizard.back')}</Button>}
          {step === 3 ? <div className={w.publishActions}>
            {saved.editable && <Button variant="secondary" disabled={busy} loading={saved.save.isPending} onClick={saveDraft}>{t('drafts.save')}</Button>}
            {/* File-submission tasks have no questions to print, so the PDF export would only confuse. */}
            {draft?.type !== 'upload' && <Button variant="secondary" icon={<Printer size={16} />} disabled={busy} onClick={exportDraft}>{t('assignWizard.exportPdf')}</Button>}
            <Button className={w.next} disabled={generate.isPending || uploadRubric.isPending} loading={publish.isPending} onClick={onPublish}>{publish.isPending ? t('assign.publishing') : t('assign.publish')}</Button>
          </div> : <Button className={w.next} disabled={generate.isPending || uploadRubric.isPending} loading={publish.isPending} onClick={() => {
            if (step === 1) continueSetup();
            else if (step === 2) { if (validateContent()) setStep(3); }
          }}>{t('assignWizard.continue')}</Button>}
        </footer>
      </div>
    }</QueryState>
  </TeacherFrame>;
}

function QuestionPreview({ question, index, children }: { question: GeneratedQuestion; index: number; children: ReactNode }) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(!question.text.trim());
  return <details className={w.questionPreview} open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>
      <strong>{t('assign.questionN', {n:index + 1})}</strong>
      <span>{question.text || t('assignWizard.writeQuestion')}</span>
      <span className={w.typeBadge}>{t(`questionTypes.${question.type}`)}</span>
      <span className={w.points}>{question.points} pts</span>
      <Pencil size={18} aria-label={t('assignWizard.edit')} />
    </summary>
    {children}
  </details>;
}
