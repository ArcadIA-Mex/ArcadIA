import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderOpen, ListChecks, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { AssignmentType, GeneratedQuestion, GenerateAssignmentData, QuestionSource, QuestionType } from '@/api';
import { messageForError, teacher } from '@/api';
import { UpcomingCard } from '@/features/home/TeacherSide';
import { gradeKey, useI18n } from '@/i18n';
import { endOfDaySeconds } from '@/lib/time';
import { Badge, Button, Checkbox, EmptyState, FormError, HeroBand, Muted, PageColumns, QueryState, Select, Stepper, Tabs, TextArea, TextField, useToast } from '@/ui';
import styles from './assignments.module.css';
import type { SelectedUnit } from './CurriculumPicker';
import { CurriculumPicker } from './CurriculumPicker';
import { QuestionEditor } from './QuestionEditor';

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
  rubric: string;
}

type Step = 0 | 1 | 2;
const TYPES: QuestionType[] = ['mcq', 'open', 'true_false', 'fill_blank'];
const COUNTS = ['3', '5', '8', '10'];
const TITLE_MAX = 100;

/** Three-step task creation (Figma "Nueva tarea" 490:807, 490:1204, 490:1497). */
export function NewAssignmentPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const [step, setStep] = useState<Step>(0);
  const [classId, setClassId] = useState<string | null>(() => params.get('classId'));
  const [unit, setUnit] = useState<SelectedUnit | null>(null);
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'ai' | 'manual'>('ai');
  const [prompt, setPrompt] = useState('');
  const [count, setCount] = useState('5');
  const [types, setTypes] = useState<QuestionType[]>([]);
  const [promptError, setPromptError] = useState<string>();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const activeClass = classes.data?.find((c) => c.id === classId) ?? classes.data?.[0];
  const activeClassId = activeClass?.id ?? null;

  const generate = useMutation({
    mutationFn: (data: GenerateAssignmentData) => teacher.generateAssignment(data),
    onSuccess: (r, data) => {
      setDraft({
        classId: data.classId!,
        unitId: r.unitId,
        fuentes: r.fuentes,
        type: r.assignmentType,
        title: title.trim() || r.title,
        instructions: r.instructions,
        maxScore: String(r.suggestedMaxScore),
        due: '',
        questions: r.questions,
        rubric: '',
      });
      setEditing(null);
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
        rubric: d.rubric.trim() || undefined,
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
      navigate(`/docente/tareas/${res.id}`);
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  function onGenerate() {
    if (!activeClassId) return;
    if (!prompt.trim()) return setPromptError(t('assign.promptRequired'));
    setPromptError(undefined);
    // The API takes one free-text prompt, so count and types travel inside it.
    const extras = [
      t('screens.wizard.promptCount', { n: count }),
      types.length ? t('screens.wizard.promptTypes', { types: types.map((ty) => t(`questionTypes.${ty}`)).join(', ') }) : null,
    ].filter(Boolean);
    generate.mutate({ prompt: `${prompt.trim()}\n${extras.join('. ')}.`, classId: activeClassId, tocItemId: unit?.tocItemId });
  }

  function startManual() {
    if (!activeClassId) return;
    setDraft({
      classId: activeClassId,
      unitId: unit?.tocItemId ?? null,
      fuentes: [],
      type: 'qa',
      title: title.trim(),
      instructions: '',
      maxScore: '100',
      due: '',
      questions: [{ text: '', points: 10, type: 'open' }],
      rubric: '',
    });
    setEditing(0);
  }

  const update = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const setQuestion = (i: number, q: GeneratedQuestion) =>
    setDraft((d) => (d ? { ...d, questions: d.questions.map((x, j) => (j === i ? q : x)) } : d));
  const removeQuestion = (i: number) => {
    setDraft((d) => (d ? { ...d, questions: d.questions.filter((_, j) => j !== i) } : d));
    setEditing(null);
  };
  const move = (i: number, delta: -1 | 1) =>
    setDraft((d) => {
      if (!d) return d;
      const qs = [...d.questions];
      const [q] = qs.splice(i, 1);
      qs.splice(i + delta, 0, q!);
      return { ...d, questions: qs };
    });
  const pointsTotal = draft?.questions.reduce((s, q) => s + (q.points || 0), 0) ?? 0;

  /** A starting rubric: one criterion per question with its points, for the teacher to edit. */
  function rubricFromQuestions() {
    if (!draft) return;
    const lines = draft.questions
      .filter((q) => q.text.trim())
      .map((q, i) => t('screens.wizard.rubricLine', { n: i + 1, text: q.text.trim(), points: q.points }));
    update({ rubric: lines.join('\n') });
  }

  function toContent() {
    if (draft && title.trim()) update({ title: title.trim() });
    setFormError(null);
    setStep(1);
  }

  function toReview() {
    if (!draft || (draft.type === 'qa' && !draft.questions.some((q) => q.text.trim()))) {
      return setFormError(t('screens.wizard.needContent'));
    }
    setFormError(null);
    setEditing(null);
    setStep(2);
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

  const classLabel = activeClass ? t('assign.classOption', { grade: t(gradeKey(activeClass.grade)), group: activeClass.group_name, subject: activeClass.subject }) : '';

  const hero = (
    <HeroBand title={t('assign.newTitle')} subtitle={t('screens.wizard.subtitle')} overlap={110}>
      <Stepper
        label={t('screens.wizard.steps')}
        current={step}
        steps={[t('screens.wizard.stepSetup'), t('screens.wizard.stepContent'), t('screens.wizard.stepReview')]}
      />
    </HeroBand>
  );

  const setupStep = (list: NonNullable<typeof classes.data>) => (
    <div className={styles.stepBody}>
      <div>
        <h2 className={styles.stepHeading}>{t('screens.wizard.setupTitle')}</h2>
        <Muted>{t('screens.wizard.setupText')}</Muted>
      </div>
      <TextField
        label={t('screens.wizard.titleLabel')}
        value={title}
        maxLength={TITLE_MAX}
        hint={`${t('screens.wizard.titleHint')} ${title.length}/${TITLE_MAX}`}
        onChange={(e) => setTitle(e.target.value)}
      />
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
      {activeClassId && (
        <div className={styles.unitBlock}>
          <CurriculumPicker classId={activeClassId} value={unit} onChange={setUnit} />
        </div>
      )}
      <div className={styles.actions}>
        <span />
        <Button onClick={toContent}>{t('screens.wizard.next')}</Button>
      </div>
    </div>
  );

  const contentStep = (
    <div className={styles.stepBody}>
      <div>
        <h2 className={styles.stepHeading}>{t('screens.wizard.contentTitle')}</h2>
        <Muted>{t('screens.wizard.contentText')}</Muted>
      </div>
      <div className={styles.modeTabs}>
        <Tabs
          label={t('screens.wizard.tabs')}
          value={mode}
          onChange={setMode}
          tabs={[
            { value: 'ai', label: t('screens.wizard.tabAi') },
            { value: 'manual', label: t('screens.wizard.tabManual') },
          ]}
        />
      </div>
      {mode === 'ai' ? (
        <div className={styles.aiPanel}>
          <TextArea
            label={t('screens.wizard.promptLabel')}
            placeholder={t('assign.promptPh')}
            rows={3}
            value={prompt}
            error={promptError}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <div className={styles.aiOptions}>
            <Select
              label={t('screens.wizard.countLabel')}
              value={count}
              onChange={(e) => setCount(e.target.value)}
              options={COUNTS.map((c) => ({ value: c, label: c }))}
            />
            <fieldset className={styles.typeSet}>
              <legend className={styles.blockTitle}>{t('screens.wizard.typesLabel')}</legend>
              <div className={styles.typeGrid}>
                {TYPES.map((ty) => (
                  <Checkbox
                    key={ty}
                    label={t(`questionTypes.${ty}`)}
                    checked={types.includes(ty)}
                    onChange={(e) => setTypes((cur) => (e.target.checked ? [...cur, ty] : cur.filter((x) => x !== ty)))}
                  />
                ))}
              </div>
            </fieldset>
          </div>
          <div className={styles.aiAction}>
            <Button icon={<Sparkles size={16} />} loading={generate.isPending} onClick={onGenerate}>
              {generate.isPending ? t('assign.generating') : t('assign.generate')}
            </Button>
          </div>
        </div>
      ) : (
        !draft && (
          <div className={styles.aiPanel}>
            <Button variant="secondary" icon={<Plus size={16} />} onClick={startManual}>
              {t('screens.wizard.startManual')}
            </Button>
          </div>
        )
      )}

      <section className={styles.previewList} aria-labelledby="wizard-preview">
        <h3 id="wizard-preview" className={styles.blockTitle}>
          {t('screens.wizard.preview', { n: draft?.questions.length ?? 0 })}
        </h3>
        {draft?.type === 'qa' && <Muted>{t('screens.wizard.checkKeys')}</Muted>}
        {!draft ? (
          <Muted>{t('screens.wizard.noQuestions')}</Muted>
        ) : draft.type !== 'qa' ? (
          <Muted>{t('assign.comprehension')}</Muted>
        ) : (
          <>
            <ol className={styles.qRows}>
              {draft.questions.map((q, i) =>
                editing === i ? (
                  <QuestionEditor
                    key={i}
                    index={i}
                    total={draft.questions.length}
                    question={q}
                    onChange={(next) => setQuestion(i, next)}
                    onRemove={() => removeQuestion(i)}
                    onMove={(delta) => move(i, delta)}
                    onDone={() => setEditing(null)}
                  />
                ) : (
                  <li key={i} className={styles.qRow}>
                    <span className={styles.qNum}>{t('screens.wizard.questionN', { n: i + 1 })}</span>
                    <span className={styles.qBody}>
                      <span className={styles.qText}>{q.text || '—'}</span>
                      {/* AI answer keys can be wrong; show them so the teacher checks before publishing. */}
                      {q.type !== 'open' && (
                        <span className={styles.qAnswer} data-missing={!q.answer || undefined}>
                          {q.answer ? t('screens.wizard.answerKey', { answer: q.answer }) : t('screens.wizard.answerMissing')}
                        </span>
                      )}
                    </span>
                    <span className={styles.qType} data-type={q.type}>
                      {t(`questionTypes.${q.type}`)}
                    </span>
                    <span className={styles.qPts}>{t('screens.wizard.pts', { n: q.points })}</span>
                    <Button variant="ghost" size="sm" aria-label={t('screens.wizard.editQuestion', { n: i + 1 })} onClick={() => setEditing(i)}>
                      <Pencil size={16} />
                    </Button>
                    <Button variant="ghost" size="sm" aria-label={`${t('assign.removeQuestion')} ${i + 1}`} onClick={() => removeQuestion(i)}>
                      <Trash2 size={16} />
                    </Button>
                  </li>
                ),
              )}
            </ol>
            <div>
              <Button
                variant="secondary"
                size="sm"
                icon={<Plus size={16} />}
                onClick={() => {
                  update({ questions: [...draft.questions, { text: '', points: 10, type: 'open' }] });
                  setEditing(draft.questions.length);
                }}
              >
                {t('assign.addQuestion')}
              </Button>
            </div>
          </>
        )}
      </section>
      <FormError>{formError}</FormError>
      <div className={styles.actions}>
        <Button variant="secondary" onClick={() => setStep(0)}>
          {t('screens.wizard.back')}
        </Button>
        <Button onClick={toReview}>{t('screens.wizard.next')}</Button>
      </div>
    </div>
  );

  const reviewStep = draft && (
    <div className={styles.stepBody}>
      <div>
        <h2 className={styles.stepHeading}>{t('screens.wizard.reviewTitle')}</h2>
        <Muted>{t('screens.wizard.previewText')}</Muted>
      </div>
      <div className={styles.summary}>
        <span className={styles.summaryIcon} aria-hidden>
          <FolderOpen size={36} />
        </span>
        <div className={styles.summaryText}>
          <p className={styles.summaryTitle}>
            {draft.title || t('screens.wizard.tag')} <Badge tone="success">{t('screens.wizard.tag')}</Badge>
          </p>
          <Muted>{classLabel}</Muted>
          {unit && <Muted>{t('screens.wizard.unitLine', { unit: unit.title })}</Muted>}
          <Muted className="tabular">{draft.type === 'qa' ? t('assign.pointsTotal', { total: pointsTotal, max: draft.maxScore || '—' }) : null}</Muted>
        </div>
        <Button variant="secondary" size="sm" icon={<Pencil size={16} />} onClick={() => setStep(0)}>
          {t('screens.wizard.edit')}
        </Button>
      </div>
      <TextField label={t('screens.wizard.titleLabel')} value={draft.title} maxLength={TITLE_MAX} onChange={(e) => update({ title: e.target.value })} />
      <TextArea label={t('screens.wizard.instructions')} rows={3} value={draft.instructions} onChange={(e) => update({ instructions: e.target.value })} />

      <section className={styles.delivery} aria-labelledby="wizard-delivery">
        <div>
          <h3 id="wizard-delivery" className={styles.stepHeading}>
            {t('screens.wizard.delivery')}
          </h3>
          <Muted>{t('screens.wizard.deliveryText')}</Muted>
        </div>
        <div className={styles.fields}>
          <TextField label={t('assign.dueDate')} type="date" value={draft.due} onChange={(e) => update({ due: e.target.value })} />
          <TextField label={t('assign.maxScore')} type="number" min={1} max={100} value={draft.maxScore} onChange={(e) => update({ maxScore: e.target.value })} />
        </div>
      </section>
      <section className={styles.rubric} aria-labelledby="wizard-rubric">
        <div className={styles.rubricHead}>
          <div>
            <h3 id="wizard-rubric" className={styles.stepHeading}>
              {t('screens.wizard.rubricTitle')}
            </h3>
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
      <FormError>{formError}</FormError>
      <div className={styles.actions}>
        <Button variant="secondary" onClick={() => setStep(1)}>
          {t('screens.wizard.back')}
        </Button>
        <Button onClick={onPublish} loading={publish.isPending}>
          {publish.isPending ? t('assign.publishing') : t('assign.publish')}
        </Button>
      </div>
    </div>
  );

  return (
    <>
      {hero}
      <PageColumns
        main={
          <section className={styles.wizard}>
            <QueryState query={classes}>
              {(list) =>
                list.length === 0 ? (
                  <EmptyState title={t('home.teacher.noClasses')} text={t('home.teacher.noClassesText')} />
                ) : step === 0 ? (
                  setupStep(list)
                ) : step === 1 || !reviewStep ? (
                  contentStep
                ) : (
                  reviewStep
                )
              }
            </QueryState>
          </section>
        }
        side={<UpcomingCard />}
      />
    </>
  );
}
