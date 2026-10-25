import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ListChecks, Plus, Sparkles } from 'lucide-react';
import type { AssignmentType, GeneratedQuestion, GenerateAssignmentData, QuestionSource, QuestionType } from '@/api';
import { messageForError, teacher } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import { endOfDaySeconds } from '@/lib/time';
import { Button, Card, Checkbox, EmptyState, FormError, Muted, QueryState, Select, TextArea, TextField, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import styles from './assignments.module.css';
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
  /** Teacher's own grading criteria, sent with the assignment; the AI grades submissions against it as a draft. */
  rubric: string;
}

export function NewAssignmentPage() {
  const { t, locale } = useI18n();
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

  const activeClassId = classes.data?.find(c => c.id === classId)?.id ?? classes.data?.[0]?.id ?? null;
  const from = params.get('from');
  const parentPath = from === 'activity' ? '/docente/actividades/nueva' : from === 'assessments' ? '/docente/calificar' : from === 'class' && activeClassId ? `/docente/clases/${encodeURIComponent(activeClassId)}` : '/docente/tareas';
  const parentLabel = from === 'activity' ? (locale === 'es' ? 'Actividad' : 'Activity') : from === 'assessments' ? (locale === 'es' ? 'Evaluaciones' : 'Assessments') : from === 'class' ? t('tclass.studentBack') : t('assign.title');

  useEffect(() => {
    if (params.get('type') === 'upload' && activeClassId && !draft) {
      // Opens the upload draft once the teacher's classes load (?type=upload links).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDraft({ classId: activeClassId, unitId: null, fuentes: [], type: 'upload', title: '', instructions: '', maxScore: '100', due: '', questions: [], rubric: '' });
    }
  }, [activeClassId, draft, params]);

  const generate = useMutation({
    mutationFn: (data: GenerateAssignmentData) => teacher.generateAssignment(data),
    onSuccess: (r, data) => {
      setDraft({
        classId: data.classId!,
        unitId: r.unitId,
        fuentes: r.fuentes,
        type: r.assignmentType,
        title: r.title,
        instructions: r.instructions,
        maxScore: String(r.suggestedMaxScore),
        due: '',
        questions: r.questions,
        rubric: '',
      });
      toast.success(t('assign.generated'));
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const publish = useMutation({
    mutationFn: (d: Draft) =>
      teacher.createAssignment({
        classId: d.classId,
        unitId: d.unitId ?? undefined,
        fuentes: d.fuentes,
        title: d.title.trim() || undefined,
        instructions: d.instructions.trim(),
        assignmentType: d.type,
        dueAt: d.due ? endOfDaySeconds(d.due) : undefined,
        maxScore: Number(d.maxScore),
        rubric: d.type === 'upload' ? undefined : d.rubric.trim() || undefined,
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
      navigate(`/docente/tareas/${res.id}${from === 'assessments' ? '?from=assessments' : ''}`);
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  function onGenerate() {
    if (!activeClassId) return;
    if (!prompt.trim()) return setPromptError(t('assign.promptRequired'));
    setPromptError(undefined);
    const count = Number(questionCount);
    if (!Number.isInteger(count) || count < 1 || count > 40) return setPromptError(locale === 'es' ? 'Elige entre 1 y 40 preguntas.' : 'Choose between 1 and 40 questions.');
    generate.mutate({ prompt: prompt.trim(), classId: activeClassId!, tocItemId: unit?.tocItemId, questionCount: count, questionTypes });
  }

  function onPublish() {
    if (!draft) return;
    const valid = draft.questions.filter((q) => q.text.trim());
    const max = Number(draft.maxScore);
    if (!draft.instructions.trim()) return setFormError(t('assign.instructionsRequired'));
    if (draft.type === 'qa' && valid.length === 0) return setFormError(t('assign.questionsRequired'));
    if (!Number.isFinite(max) || max < 1 || max > 100) return setFormError(t('assign.scoreInvalid'));
    if (valid.some((q) => q.type === 'mcq' && (!q.answer || (q.options ?? []).some((o) => !o.trim())))) {
      return setFormError(t('assign.optionsInvalid'));
    }
    setFormError(null);
    publish.mutate(draft);
  }

  function onUseGeneratedQuestions() {
    setDraft(null);
    setFormError(null);
    setPromptError(undefined);
  }

  /** A starting rubric: one criterion per question with its points, for the teacher to edit. */
  function rubricFromQuestions() {
    if (!draft) return;
    const lines = draft.questions
      .filter((q) => q.text.trim())
      .map((q, i) => t('screens.wizard.rubricLine', { n: i + 1, text: q.text.trim(), points: q.points }));
    update({ rubric: lines.join('\n') });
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
  const isFileSubmission = draft?.type === 'upload';

  const steps = locale === 'es' ? ['Configuración', 'Contenido', 'Revisar y publicar'] : ['Configuration', 'Content', 'Review & publish'];
  const activeStep = draft ? 3 : prompt.trim() ? 2 : 1;

  return (
    <TeacherFrame title={t('assign.newTitle')} subtitle={t('assign.newSubtitle')} surface
      back={{ to: parentPath, label: parentLabel, current: t('assign.newTitle') }}>

      {/* Scrolls sideways on phones, so it takes focus for keyboard users. */}
      <nav className={styles.progress} aria-label={locale === 'es' ? 'Pasos de la tarea' : 'Assignment steps'} tabIndex={0}>
        {steps.map((label, index) => {
          const step = index + 1;
          return <div key={label} className={`${styles.progressStep} ${step <= activeStep ? styles.progressStepActive : ''}`}>
            <span>{step}</span><strong>{label}</strong>
          </div>;
        })}
      </nav>

      <QueryState query={classes}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState title={t('home.teacher.noClasses')} text={t('home.teacher.noClassesText')} />
          ) : (
            <div className={styles.assignmentSteps}>
              <Card>
                <div className={styles.step}>
                  <h2 className={styles.stepTitle}>{t('assign.stepSource')}</h2>
                  <Select
                    label={t('assign.class')}
                    disabled={generate.isPending}
                    value={activeClassId ?? ''}
                    onChange={(e) => {
                      setClassId(e.target.value);
                      setUnit(null);
                      setDraft(null);
                    }}
                    options={list.map((c) => ({
                      value: c.id,
                      label: t('assign.classOption', { grade: t(gradeKey(c.grade)), group: c.group_name, subject: c.subject }),
                    }))}
                  />
                  {activeClassId && <CurriculumPicker classId={activeClassId} value={unit} onChange={setUnit} />}
                </div>
              </Card>

              <Card>
                <div className={styles.step}>
                  <h2 className={styles.stepTitle}>{t('assign.stepGenerate')}</h2>
                  {!isFileSubmission && (
                    <>
                      <Button variant="secondary" disabled={generate.isPending || publish.isPending} onClick={() => {
                        if (activeClassId) setDraft({ classId: activeClassId, unitId: null, fuentes: [], type: 'upload', title: '', instructions: '', maxScore: '100', due: '', questions: [], rubric: '' });
                      }}>{locale === 'es' ? 'Crear tarea con entrega de archivo' : 'Create a file submission assignment'}</Button>
                      <Muted>{locale === 'es' ? 'Escribe una descripción sin generar preguntas. Los estudiantes entregarán un archivo.' : 'Write a description without generating questions. Students will submit a file.'}</Muted>
                      <TextArea
                        label={t('assign.prompt')}
                        placeholder={t('assign.promptPh')}
                        rows={3}
                        value={prompt}
                        error={promptError}
                        onChange={(e) => setPrompt(e.target.value)}
                      />
                      <TextField
                        label={locale === 'es' ? 'Número de preguntas' : 'Number of questions'}
                        type="number"
                        min={1}
                        max={40}
                        value={questionCount}
                        disabled={generate.isPending}
                        onChange={(e) => setQuestionCount(e.target.value)}
                      />
                      <fieldset className={styles.typeOptions}>
                        <legend>{locale === 'es' ? 'Tipos de pregunta' : 'Question types'}</legend>
                        <div className={styles.typeOptionsList}>
                          {GENERATABLE_QUESTION_TYPES.map((type) => {
                            const selected = questionTypes.includes(type);
                            return (
                              <Checkbox
                                key={type}
                                label={t(`questionTypes.${type}`)}
                                checked={selected}
                                disabled={selected && questionTypes.length === 1}
                                onChange={() => setQuestionTypes((current) => selected ? current.filter((item) => item !== type) : [...current, type])}
                              />
                            );
                          })}
                        </div>
                        <Muted>{locale === 'es' ? 'Si eliges varios tipos, la IA los repartirá de forma equilibrada.' : 'When you choose multiple types, AI distributes them as evenly as possible.'}</Muted>
                      </fieldset>
                      <div>
                        <Button icon={<Sparkles size={16} />} loading={generate.isPending} onClick={onGenerate}>
                          {generate.isPending ? t('assign.generating') : t('assign.generate')}
                        </Button>
                      </div>
                    </>
                  )}
                  {isFileSubmission && (
                    <>
                      <Muted>{locale === 'es' ? 'Entrega de archivo seleccionada. Configura las instrucciones y publica la tarea.' : 'File submission selected. Configure the instructions and publish the assignment.'}</Muted>
                      <div>
                        <Button variant="secondary" disabled={publish.isPending} onClick={onUseGeneratedQuestions}>
                          {locale === 'es' ? 'Usar preguntas generadas' : 'Use generated questions instead'}
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </Card>

              {draft && (
                <Card>
                  <div className={styles.step}>
                    <h2 className={styles.stepTitle}>{t('assign.stepEdit')}</h2>
                    <div className={styles.fields}>
                      <TextField label={t('assign.fieldTitle')} value={draft.title} onChange={(e) => update({ title: e.target.value })} />
                      <TextField
                        label={t('assign.maxScore')}
                        type="number"
                        min={1}
                        max={100}
                        value={draft.maxScore}
                        onChange={(e) => update({ maxScore: e.target.value })}
                      />
                      <TextField label={t('assign.dueDate')} type="date" value={draft.due} onChange={(e) => update({ due: e.target.value })} />
                    </div>
                    <TextArea label={t('assign.instructions')} rows={3} value={draft.instructions} onChange={(e) => update({ instructions: e.target.value })} />

                    {draft.type === 'qa' ? (
                      <>
                        <h3 className={styles.stepTitle}>{t('assign.questions')}</h3>
                        <Muted>{t('screens.wizard.checkKeys')}</Muted>
                        <ol className={styles.questions}>
                          {draft.questions.map((q, i) => (
                            <QuestionEditor
                              key={i}
                              index={i}
                              total={draft.questions.length}
                              question={q}
                              onChange={(next) => setQuestion(i, next)}
                              onRemove={() => update({ questions: draft.questions.filter((_, j) => j !== i) })}
                              onMove={(delta) => move(i, delta)}
                              answerKey={
                                // AI answer keys can be wrong and they drive auto-grading, so each one is spelled out.
                                q.type === 'open' || q.type === 'short' ? undefined : (
                                  <span className={styles.answerKey} data-missing={!q.answer || undefined}>
                                    {q.answer ? t('screens.wizard.answerKey', { answer: q.answer }) : t('screens.wizard.answerMissing')}
                                  </span>
                                )
                              }
                            />
                          ))}
                        </ol>
                        <div>
                          <Button
                            variant="secondary"
                            icon={<Plus size={16} />}
                            onClick={() => update({ questions: [...draft.questions, { text: '', points: 10, type: 'open' }] })}
                          >
                            {t('assign.addQuestion')}
                          </Button>
                        </div>
                      </>
                    ) : (
                      <Muted>{draft.type === 'upload' ? (locale === 'es' ? 'Entrega de archivo · Revisión manual del docente' : 'File submission · Teacher reviews and grades manually') : t('assign.comprehension')}</Muted>
                    )}

                    {draft.type !== 'upload' && (
                      <section className={styles.rubricSection} aria-labelledby="assign-rubric">
                        <div className={styles.rubricHead}>
                          <div>
                            <h3 id="assign-rubric" className={styles.stepTitle}>{t('screens.wizard.rubricTitle')}</h3>
                            <Muted>{t('screens.wizard.rubricText')}</Muted>
                          </div>
                          {draft.type === 'qa' && (
                            <Button variant="secondary" size="sm" icon={<ListChecks size={16} />} onClick={rubricFromQuestions}>
                              {t('screens.wizard.rubricFromQuestions')}
                            </Button>
                          )}
                        </div>
                        <TextArea
                          label={t('screens.wizard.rubricLabel')}
                          rows={5}
                          placeholder={t('screens.wizard.rubricPh')}
                          hint={t('screens.wizard.rubricHint')}
                          value={draft.rubric}
                          onChange={(e) => update({ rubric: e.target.value })}
                        />
                      </section>
                    )}
                  </div>
                </Card>
              )}

              {draft && (
                <div className={styles.footer}>
                  <Muted className="tabular">
                    {draft.type === 'qa' ? t('assign.pointsTotal', { total: pointsTotal, max: draft.maxScore || '—' }) : null}
                  </Muted>
                  <FormError>{formError}</FormError>
                  <Button onClick={onPublish} loading={publish.isPending}>
                    {publish.isPending ? t('assign.publishing') : t('assign.publish')}
                  </Button>
                </div>
              )}
            </div>
          )
        }
      </QueryState>
    </TeacherFrame>
  );
}
