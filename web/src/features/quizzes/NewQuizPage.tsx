import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { messageForError, teacher } from '@/api';
import type { MixedQuizQuestion, QuizGenerateInput } from '@/api/proposed';
import { quizzes } from '@/api/proposed';
import type { SelectedUnit } from '@/features/assignments/CurriculumPicker';
import { CurriculumPicker } from '@/features/assignments/CurriculumPicker';
import assignStyles from '@/features/assignments/assignments.module.css';
import { gradeKey, useI18n } from '@/i18n';
import { BackLink, Badge, Button, Card, CardHeader, EmptyState, FormError, PageHeader, QueryState, Row, Select, Stack, TextArea, TextField, useToast } from '@/ui';
import styles from './quizzes.module.css';

const LIMITS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120];

export function NewQuizPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: () => teacher.classes() });
  const [classId, setClassId] = useState<string | null>(null);
  const [unit, setUnit] = useState<SelectedUnit | null>(null);
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState('10');
  const [openPct, setOpenPct] = useState(30);
  const [limit, setLimit] = useState('20');
  const [questions, setQuestions] = useState<MixedQuizQuestion[] | null>(null);
  const [regenerating, setRegenerating] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeClassId = classId ?? classes.data?.[0]?.id ?? null;
  const n = Math.min(30, Math.max(5, Number(count) || 5));
  const openCount = Math.round((n * openPct) / 100);
  const input = (): QuizGenerateInput => ({
    classId: activeClassId!,
    tocItemId: unit?.tocItemId,
    topic: topic.trim() || unit?.title || '',
    count: n,
    open_ratio: openPct / 100,
    language: 'es',
  });

  const generate = useMutation({
    mutationFn: () => quizzes.generate(input()),
    onSuccess: (r) => {
      setQuestions(r.questions);
      if (!topic.trim()) setTopic(r.topic);
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const publish = useMutation({
    mutationFn: (qs: MixedQuizQuestion[]) =>
      quizzes.publish({ classId: activeClassId!, topic: topic.trim() || unit?.title || '', questions: qs, time_limit_minutes: Number(limit) || null }),
    onSuccess: () => {
      toast.success(t('quizGen.published'));
      void qc.invalidateQueries({ queryKey: ['teacher', 'quiz-history'] });
      navigate('/docente/quizzes');
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  async function regenerate(i: number) {
    if (!questions) return;
    setRegenerating(i);
    try {
      const q = await quizzes.regenerateQuestion({ ...input(), index: i, type: questions[i]!.type, exclude: questions.map((x) => x.pregunta) });
      setQuestions((qs) => qs?.map((x, j) => (j === i ? q : x)) ?? null);
    } catch (err) {
      toast.error(messageForError(err, t('errors.generic')));
    } finally {
      setRegenerating(null);
    }
  }

  const set = (i: number, patch: Partial<MixedQuizQuestion>) => setQuestions((qs) => qs?.map((x, j) => (j === i ? { ...x, ...patch } : x)) ?? null);

  function onPublish() {
    if (!questions || questions.length < 5) return setError(t('quizGen.needQuestions'));
    if (questions.some((q) => q.type === 'mcq' && (q.opciones.length !== 4 || q.opciones.some((o) => !o.trim()) || !q.opciones.includes(q.respuesta)))) {
      return setError(t('quizGen.optionsInvalid'));
    }
    setError(null);
    publish.mutate(questions);
  }

  return (
    <Stack>
      <div>
        <BackLink to="/docente/quizzes">{t('quizGen.title')}</BackLink>
        <PageHeader title={t('quizGen.newTitle')} subtitle={t('quizGen.newSubtitle')} />
      </div>
      <QueryState query={classes}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState title={t('home.teacher.noClasses')} />
          ) : (
            <>
              <Card>
                <CardHeader title={t('quizGen.settings')} />
                <Stack gap={5}>
                  <Select
                    label={t('assign.class')}
                    value={activeClassId ?? ''}
                    onChange={(e) => {
                      setClassId(e.target.value);
                      setUnit(null);
                    }}
                    options={list.map((c) => ({ value: c.id, label: t('assign.classOption', { grade: t(gradeKey(c.grade)), group: c.group_name, subject: c.subject }) }))}
                  />
                  {activeClassId && <CurriculumPicker classId={activeClassId} value={unit} onChange={setUnit} />}
                  <div className={styles.settings}>
                    <TextField label={t('quizGen.topic')} placeholder={t('quizGen.topicPh')} value={topic} onChange={(e) => setTopic(e.target.value)} />
                    <TextField label={t('quizGen.count')} type="number" min={5} max={30} value={count} onChange={(e) => setCount(e.target.value)} />
                    <div className={styles.range}>
                      <label htmlFor="mix">{t('quizGen.mix', { pct: openPct })}</label>
                      <input id="mix" type="range" min={0} max={100} step={10} value={openPct} onChange={(e) => setOpenPct(Number(e.target.value))} />
                      <span style={{ fontSize: 'var(--text-label)', color: 'var(--color-text-muted)' }}>{t('quizGen.mixHint', { open: openCount, mcq: n - openCount })}</span>
                    </div>
                    <Select
                      label={t('quizGen.timeLimit')}
                      value={limit}
                      onChange={(e) => setLimit(e.target.value)}
                      options={LIMITS.map((m) => ({ value: String(m), label: m ? t('quizGen.minutes', { n: m }) : t('quizGen.noLimit') }))}
                    />
                  </div>
                  <div>
                    <Button icon={<Sparkles size={16} />} onClick={() => generate.mutate()} loading={generate.isPending}>
                      {generate.isPending ? t('quizGen.generating') : t('quizGen.generate')}
                    </Button>
                  </div>
                </Stack>
              </Card>

              {questions && (
                <Card>
                  <CardHeader title={t('quizGen.preview')} />
                  <ol className={styles.questions}>
                    {questions.map((q, i) => (
                      <li key={i} className={styles.question} aria-label={t('assign.questionN', { n: i + 1 })}>
                        <div className={styles.qHead}>
                          <Row gap={2}>
                            <strong>{t('assign.questionN', { n: i + 1 })}</strong>
                            <Badge tone={q.type === 'open' ? 'info' : 'neutral'}>{q.type === 'open' ? t('quizGen.open') : t('quizGen.mcq')}</Badge>
                          </Row>
                          <Row gap={1}>
                            <Button variant="ghost" size="sm" icon={<RefreshCw size={14} />} loading={regenerating === i} onClick={() => regenerate(i)} aria-label={t('quizGen.regenerateN', { n: i + 1 })}>
                              {t('quizGen.regenerate')}
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => setQuestions((qs) => qs?.filter((_, j) => j !== i) ?? null)} aria-label={`${t('assign.removeQuestion')} ${i + 1}`}>
                              <Trash2 size={16} />
                            </Button>
                          </Row>
                        </div>
                        <TextArea label={t('assign.questionText')} rows={2} value={q.pregunta} onChange={(e) => set(i, { pregunta: e.target.value })} />
                        {q.type === 'mcq' ? (
                          <fieldset className={styles.options}>
                            <legend className="sr-only">{t('assign.options')}</legend>
                            {q.opciones.map((opt, k) => (
                              <div key={k} className={styles.optionRow}>
                                <label className={styles.radio}>
                                  <input
                                    type="radio"
                                    name={`quiz-correct-${i}`}
                                    checked={!!opt && opt === q.respuesta}
                                    onChange={() => set(i, { respuesta: opt })}
                                  />
                                  {t('quizGen.answerKey')}
                                </label>
                                <TextField
                                  label={t('assign.optionN', { n: k + 1 })}
                                  value={opt}
                                  onChange={(e) => {
                                    const opciones = q.opciones.map((o, m) => (m === k ? e.target.value : o));
                                    set(i, { opciones, respuesta: q.respuesta === opt ? e.target.value : q.respuesta });
                                  }}
                                />
                              </div>
                            ))}
                          </fieldset>
                        ) : (
                          <TextArea label={t('quizGen.guide')} rows={2} value={q.explicacion} onChange={(e) => set(i, { explicacion: e.target.value })} />
                        )}
                        <div className={assignStyles.sources}>
                          {q.fuentes.map((f, k) => (
                            <span key={k} className={assignStyles.source}>
                              <BookOpen size={12} aria-hidden />
                              {t('assign.sourcePage', { book: f.libro, page: f.pagina ?? '—' })}
                              {f.seccion ? ` · ${f.seccion}` : ''}
                            </span>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ol>
                </Card>
              )}

              {questions && (
                <div className={assignStyles.footer}>
                  <span className="tabular">{t('quizGen.mixHint', { open: questions.filter((q) => q.type === 'open').length, mcq: questions.filter((q) => q.type === 'mcq').length })}</span>
                  <FormError>{error}</FormError>
                  <Button onClick={onPublish} loading={publish.isPending}>
                    {t('quizGen.publish')}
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
