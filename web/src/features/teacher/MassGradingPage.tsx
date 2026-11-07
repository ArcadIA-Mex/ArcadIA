import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { messageForError, teacher } from '@/api';
import { useI18n } from '@/i18n';
import type { MessageKey } from '@/i18n';
import { Button, FormError, buttonClass } from '@/ui';
import { TeacherFrame } from './TeacherFrame';
import { MatchingProgress } from './massGrading/MatchingProgress';
import { PaperUploads } from './massGrading/PaperUploads';
import { MASS_MAX_SCORE, RubricStep } from './massGrading/RubricStep';
import { SetupStep, type SetupFields } from './massGrading/SetupStep';
import { paperProblem, usePaperUploads } from './massGrading/usePaperUploads';
import { useRubricDraft } from './massGrading/useRubricDraft';
import styles from './massGrading.module.css';
import w from '@/features/assignments/assignmentWizard.module.css';

type Step = 1 | 2 | 3;
const STEPS: Step[] = [1, 2, 3];
const STEP_LABELS: Record<Step, MessageKey> = {
  1: 'teacherUiMassGradingStepConfiguration',
  2: 'teacherUiMassGradingStepContent',
  3: 'teacherUiMassGradingStepReview',
};
const STEP_HEADINGS: Record<Step, [MessageKey, MessageKey]> = {
  1: ['teacherUiMassGradingBasicSetup', 'teacherUiMassGradingBasicDescription'],
  2: ['teacherUiMassGradingContent', 'teacherUiMassGradingContentDescription'],
  3: ['teacherUiMassGradingReviewUpload', 'teacherUiMassGradingReviewDescription'],
};
const ACTIVE_POLL_MS = 5000;

function setupErrorKey({ title, classId }: SetupFields): MessageKey | null {
  const missingTitle = !title.trim();
  if (!classId && missingTitle) return 'teacherUiMassGradingChooseClassAndTitle';
  if (!classId) return 'massSelectClass';
  if (missingTitle) return 'massEnterTitle';
  return null;
}

/**
 * Mass grading. Without `?assignment=` it is a 3 step wizard: setup, papers, rubric. Uploading creates
 * the assignment, adds `?assignment=<id>` and switches to the progress view, where the teacher matches
 * papers to students. The same view is where a teacher comes back to later.
 */
export function MassGradingPage() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const assignmentId = params.get('assignment');
  const [step, setStep] = useState<Step>(1);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [step, assignmentId]);

  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: teacher.classes });
  const [fields, setFields] = useState<SetupFields>({ title: '', classId: '', instructions: '' });
  const rubric = useRubricDraft();
  const papers = usePaperUploads();
  const [busy, setBusy] = useState(false);
  const uploading = useRef(false);
  const [error, setError] = useState('');
  const [showSetupError, setShowSetupError] = useState(false);
  const setupError = setupErrorKey(fields);

  const progress = useQuery({
    queryKey: ['teacher', 'mass-grading', assignmentId],
    queryFn: () => teacher.massGradingProgress(assignmentId!),
    enabled: !!assignmentId,
    refetchInterval: query => busy || query.state.data?.documents.some(paper => paper.status === 'pending' || paper.status === 'grading')
      ? ACTIVE_POLL_MS : false,
  });

  // A new or changed match creates or moves a submission, so refresh grading status and the review list.
  const matched = progress.data?.documents
    .filter(paper => paper.status === 'graded')
    .map(paper => `${paper.id}:${paper.student_name}`)
    .sort()
    .join(',');
  useEffect(() => {
    if (!assignmentId || matched === undefined) return;
    void queryClient.invalidateQueries({ queryKey: ['teacher', 'grade-status', assignmentId] });
    void queryClient.invalidateQueries({ queryKey: ['teacher', 'assignment-submissions', assignmentId] });
  }, [assignmentId, matched, queryClient]);

  function addPapers(files: File[]) {
    const onServer = progress.data?.documents.filter(paper => !papers.uploads.some(upload => upload.id === paper.id)).length ?? 0;
    const problem = paperProblem(files, papers.uploads.length + onServer);
    if (problem) {
      setError(t(problem === 'tooMany' ? 'teacherUiMassGradingMaxPapers' : 'teacherUiMassGradingFileRules'));
      return;
    }
    setError('');
    papers.add(files);
  }

  async function createAssignment() {
    const created = await teacher.createAssignment({
      classId: fields.classId,
      title: fields.title.trim(),
      rubric: rubric.source.trim(),
      rubricPlan: rubric.plan,
      instructions: fields.instructions.trim(),
      assignmentType: 'upload',
      maxScore: MASS_MAX_SCORE,
    });
    setParams({ assignment: created.id }, { replace: true });
    return created.id;
  }

  async function upload() {
    if (uploading.current) return;
    if (!assignmentId && setupError) {
      setShowSetupError(true);
      setStep(1);
      return;
    }
    if (!assignmentId && !rubric.source.trim()) return setError(t('teacherUiMassGradingEnterRubric'));
    if (!assignmentId && !rubric.isConfirmed()) return setError(t('rubricPlanRequired'));
    if (!papers.remaining.length) return setError(t('teacherUiMassGradingChoosePapers'));
    uploading.current = true;
    setBusy(true);
    setError('');
    try {
      const id = assignmentId ?? await createAssignment();
      await papers.send(id, { readError: t('teacherUiMassGradingCouldNotReadFile'), uploadFailed: t('teacherUiMassGradingUploadFailed') });
      await queryClient.invalidateQueries({ queryKey: ['teacher', 'mass-grading', id] });
    } catch (cause) {
      setError(messageForError(cause, t('teacherUiMassGradingCouldNotCreate')));
    } finally {
      uploading.current = false;
      setBusy(false);
    }
  }

  function goTo(next: Step) {
    setError('');
    setStep(next);
  }
  function continueWizard() {
    if (step === 1 && setupError) {
      setShowSetupError(true);
      return;
    }
    setShowSetupError(false);
    if (step === 2 && !papers.uploads.length) return setError(t('teacherUiMassGradingChoosePapers'));
    if (step < 3) goTo((step + 1) as Step);
  }

  const wizardLocked = busy || rubric.reading;
  const wizardProgress = !assignmentId ? <nav className={w.progress} aria-label={t('teacherUiMassGradingSteps')}>
    <ol>{STEPS.map(index => <li key={index}>
      <button
        type="button"
        disabled={index > step || wizardLocked}
        aria-current={index === step ? 'step' : undefined}
        className={index <= step ? w.activeStep : ''}
        onClick={() => goTo(index)}
      >
        <span>{index}</span>{t(STEP_LABELS[index])}
      </button>
    </li>)}</ol>
  </nav> : undefined;
  const [title, description] = assignmentId
    ? ['teacherUiMassGradingProgress', 'teacherUiMassGradingProgressDescription'] as const
    : STEP_HEADINGS[step];
  const showUploads = assignmentId ? progress.data?.canUpload === true : step === 2;

  return <TeacherFrame
    surface
    heroFooter={wizardProgress}
    title={t('teacherUiMassGraderUpload')}
    subtitle={t('teacherUiMassGradingSubtitle')}
    back={{ to: '/docente/calificar', label: t('teacherUiAssessments'), current: t('teacherUiMassGraderUpload') }}
  >
    <div className={`${w.wizard} ${styles.page}`}>
      <header className={styles.progressHeader}>
        <div className={w.stepHeader}>
          <h2 ref={heading} tabIndex={-1}>{t(title)}</h2>
          <p>{t(description)}</p>
        </div>
        {assignmentId && progress.data?.canUpload && papers.remaining.length > 0 && <Button className={styles.uploadAction} loading={busy} onClick={() => void upload()}>
          {t('massUploadPending')}
        </Button>}
      </header>

      {!assignmentId && step === 1 && <SetupStep
        fields={fields}
        onChange={change => setFields(old => ({ ...old, ...change }))}
        classes={classes}
        disabled={busy}
      />}
      {!assignmentId && step === 3 && <RubricStep
        title={fields.title}
        subject={classes.data?.find(row => row.id === fields.classId)?.subject}
        paperCount={papers.uploads.length}
        instructions={fields.instructions}
        rubric={rubric}
        disabled={busy}
        onError={setError}
      />}
      {assignmentId && progress.data?.canUpload === false && <Link className={buttonClass('primary')} to={`/docente/tareas/${encodeURIComponent(assignmentId)}`}>
        {t('massSetUpRubric')}
      </Link>}
      {showUploads && <PaperUploads uploads={papers.uploads} busy={busy} onFiles={addPapers} onReject={setError} onRemove={papers.remove} />}

      <FormError>{step === 1 && showSetupError && setupError ? t(setupError) : error}</FormError>

      {!assignmentId && <div className={w.navigation}>
        {step > 1 && <Button variant="secondary" disabled={wizardLocked} onClick={() => goTo((step - 1) as Step)}>{t('teacherUiMassGradingBack')}</Button>}
        {step < 3
          ? <Button className={w.next} disabled={rubric.reading} onClick={continueWizard}>{t('teacherUiMassGradingContinue')}</Button>
          : <Button className={w.next} loading={busy} onClick={() => void upload()}>{t('teacherUiMassGraderUpload')}</Button>}
      </div>}
      {assignmentId && <MatchingProgress assignmentId={assignmentId} progress={progress} onPaperRemoved={papers.remove} onError={setError} />}
    </div>
  </TeacherFrame>;
}
