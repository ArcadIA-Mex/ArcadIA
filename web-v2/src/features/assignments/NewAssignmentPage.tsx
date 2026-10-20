import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Sparkles } from 'lucide-react';
import type { AssignmentType, GeneratedQuestion, GenerateAssignmentData, QuestionSource } from '@/api';
import { messageForError, teacher } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import { endOfDaySeconds } from '@/lib/time';
import { BackLink, Button, Card, EmptyState, FormError, Muted, PageHeader, QueryState, Select, Stack, TextArea, TextField, useToast } from '@/ui';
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
}

export function NewAssignmentPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const [classId, setClassId] = useState<string | null>(() => params.get('classId'));
  const [unit, setUnit] = useState<SelectedUnit | null>(null);
  const [prompt, setPrompt] = useState('');
  const [promptError, setPromptError] = useState<string>();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const activeClassId = classes.data?.find(c => c.id === classId)?.id ?? classes.data?.[0]?.id ?? null;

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
    generate.mutate({ prompt: prompt.trim(), classId: activeClassId!, tocItemId: unit?.tocItemId });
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

  return (
    <Stack>
      <div>
        <BackLink to="/docente/tareas">{t('assign.title')}</BackLink>
        <PageHeader title={t('assign.newTitle')} subtitle={t('assign.newSubtitle')} />
      </div>

      <QueryState query={classes}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState title={t('home.teacher.noClasses')} text={t('home.teacher.noClassesText')} />
          ) : (
            <>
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
                  <TextArea
                    label={t('assign.prompt')}
                    placeholder={t('assign.promptPh')}
                    rows={3}
                    value={prompt}
                    error={promptError}
                    onChange={(e) => setPrompt(e.target.value)}
                  />
                  <div>
                    <Button icon={<Sparkles size={16} />} loading={generate.isPending} onClick={onGenerate}>
                      {generate.isPending ? t('assign.generating') : t('assign.generate')}
                    </Button>
                  </div>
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
                      <Muted>{t('assign.comprehension')}</Muted>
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
            </>
          )
        }
      </QueryState>
    </Stack>
  );
}
