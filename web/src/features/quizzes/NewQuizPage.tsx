import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QUIZ_GENERATION_COUNT, validateQuizQuestions } from '@shared/assessments/quizQuestions';
import type { QuizQuestion } from '@/api';
import { teacher, messageForError } from '@/api';
import { useI18n, gradeKey } from '@/i18n';
import { Button, Card, EmptyState, FormError, QueryState, Select, Stack, TextArea, TextField, useConfirm } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { CurriculumPicker } from '@/features/assignments/CurriculumPicker';
import type { SelectedUnit } from '@/features/assignments/CurriculumPicker';

const { min: MIN_COUNT, max: MAX_COUNT } = QUIZ_GENERATION_COUNT;

export function NewQuizPage() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: teacher.classes });
  const [classId, setClassId] = useState(params.get('classId') ?? '');
  const [unit, setUnit] = useState<SelectedUnit | null>(null);
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState(String(MAX_COUNT));
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [error, setError] = useState('');
  const active = classes.data?.find(c => c.id === classId) ?? classes.data?.[0];
  const generate = useMutation({
    mutationFn: () => teacher.quiz({ classId: active!.id, topic: topic.trim() || unit!.title, questions: Number(count), language: locale }),
    onSuccess: result => { setQuestions(result.questions); setError(''); },
    onError: e => setError(messageForError(e, t('errors.generic'))),
  });
  const publish = useMutation({
    mutationFn: () => teacher.publishQuiz(active!.id, questions),
    onSuccess: result => { void qc.invalidateQueries({ queryKey: ['teacher'] }); navigate(`/docente/quizzes/${result.id}`); },
    onError: e => setError(messageForError(e, t('errors.generic'))),
  });
  const busy = generate.isPending || publish.isPending;
  const fromActivity = params.get('from') === 'activity';

  function update(index: number, patch: Partial<QuizQuestion>) {
    setQuestions(prev => prev.map((q, i) => i === index ? { ...q, ...patch } : q));
  }
  function startGeneration() {
    const n = Number(count);
    if (!active || (!topic.trim() && !unit) || !Number.isInteger(n) || n < MIN_COUNT || n > MAX_COUNT) {
      return setError(t('quizGen.invalidSetup', { min: MIN_COUNT, max: MAX_COUNT }));
    }
    setError('');
    generate.mutate();
  }
  async function startPublish() {
    if (!validateQuizQuestions(questions).ok) return setError(t('quizGen.invalidQuestions'));
    if (await confirm({ title: t('quizGen.confirmTitle'), message: t('quizGen.confirmBody'), confirmLabel: t('quizGen.publish') })) publish.mutate();
  }

  return <TeacherFrame title={t('quizGen.new')} subtitle={t('quizGen.subtitle')} surface
    back={{ to: fromActivity ? '/docente/actividades/nueva' : '/docente/quizzes', current: t('quizGen.new'), label: fromActivity ? t('assignWizard.parentActivity') : t('quizGen.title') }}>
    <QueryState query={classes}>{list => !list.length ? <EmptyState title={t('home.teacher.noClasses')} /> : <>
      <Card><Stack gap={4}>
        <Select label={t('assign.class')} disabled={busy} value={active?.id ?? ''}
          onChange={e => { setClassId(e.target.value); setUnit(null); setTopic(''); setQuestions([]); }}
          options={list.map(c => ({ value: c.id, label: `${t(gradeKey(c.grade))} · ${c.group_name} · ${c.subject}` }))} />
        {active && <CurriculumPicker key={active.id} classId={active.id} value={unit} onChange={setUnit} />}
        <TextField label={t('quizGen.topic')} value={topic} disabled={busy} onChange={e => setTopic(e.target.value)} />
        <TextField label={t('quizGen.count')} type="number" min={MIN_COUNT} max={MAX_COUNT} value={count} disabled={busy} onChange={e => setCount(e.target.value)} />
        <div><Button loading={generate.isPending} disabled={busy} onClick={startGeneration}>{t('quizGen.generate')}</Button></div>
      </Stack></Card>
      {!!questions.length && <>
        <p>{t('quizGen.reviewNote')}</p>
        {questions.map((q, i) => <Card key={i}><Stack gap={3}>
          <TextArea label={`${t('quizGen.question')} ${i + 1}`} value={q.pregunta} disabled={busy} onChange={e => update(i, { pregunta: e.target.value })} />
          {q.opciones.map((option, j) => <TextField key={j} label={`${t('quizGen.question')} ${i + 1} · ${t('quizGen.option')} ${j + 1}`} value={option} disabled={busy}
            onChange={e => { const opciones = [...q.opciones]; opciones[j] = e.target.value; update(i, { opciones, respuesta: q.respuesta === option ? e.target.value : q.respuesta }); }} />)}
          <Select label={`${t('quizGen.question')} ${i + 1} · ${t('quizGen.answerKey')}`} value={q.respuesta} disabled={busy}
            options={q.opciones.map(option => ({ value: option, label: option }))} onChange={e => update(i, { respuesta: e.target.value })} />
          <TextArea label={`${t('quizGen.question')} ${i + 1} · ${t('quizGen.explanation')}`} value={q.explicacion} disabled={busy} onChange={e => update(i, { explicacion: e.target.value })} />
        </Stack></Card>)}
        <div><Button loading={publish.isPending} disabled={busy} onClick={() => void startPublish()}>{t('quizGen.publish')}</Button></div>
      </>}
      <FormError>{error}</FormError>
    </>}</QueryState>
  </TeacherFrame>;
}
