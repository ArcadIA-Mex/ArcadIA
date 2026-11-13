import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QUIZ_GENERATION_COUNT, validateQuizQuestions } from '@shared/assessments/quizQuestions';
import type { QuizDraftContent, QuizQuestion } from '@/api';
import { teacher, messageForError } from '@/api';
import { useI18n, gradeKey } from '@/i18n';
import { Button, Card, EmptyState, FormError, Grid, Muted, QueryState, Row, Select, Stack, TextArea, TextField, buttonClass, useConfirm, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { CurriculumPicker } from '@/features/assignments/CurriculumPicker';
import type { SelectedUnit } from '@/features/assignments/CurriculumPicker';
import { publishedPath, useAssessmentDraft, usePrefillOnce } from '@/features/drafts/useAssessmentDraft';
import { withoutOwnNumber } from '@/features/drafts/questionText';

const { min: MIN_COUNT, max: MAX_COUNT } = QUIZ_GENERATION_COUNT;

export function NewQuizPage() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const classes = useQuery({ queryKey: ['teacher', 'classes'], queryFn: teacher.classes });
  const [classId, setClassId] = useState(params.get('classId') ?? '');
  const [unit, setUnit] = useState<SelectedUnit | null>(null);
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState(String(MAX_COUNT));
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [error, setError] = useState('');
  const active = classes.data?.find(c => c.id === classId) ?? classes.data?.[0];

  // ?draft= opens a saved quiz draft (for example one the assistant created) with its questions filled in.
  const saved = useAssessmentDraft(params.get('draft'));
  const draftFileIds = saved.draft?.status === 'draft' ? saved.draft.content.generation?.fileIds ?? [] : [];
  const [draftProblem, setDraftProblem] = useState<'drafts.classUnavailable' | 'drafts.wrongKind' | null>(null);
  const [jumpToReview, setJumpToReview] = useState(false);
  // A loaded draft folds the generator into a one-line summary; the teacher can open it to generate again.
  const [generatorOpen, setGeneratorOpen] = useState(true);
  usePrefillOnce(saved.draft, !!classes.data, loaded => {
    if (loaded.kind !== 'cuestionario' && loaded.kind !== 'examen') return setDraftProblem('drafts.wrongKind');
    if (loaded.status !== 'draft') return;
    // Never fall back to another class: a draft for a class that is gone must be fixed by the teacher.
    if (!classes.data!.some(c => c.id === loaded.classId)) return setDraftProblem('drafts.classUnavailable');
    const content = loaded.content as QuizDraftContent;
    setClassId(loaded.classId);
    setTopic(content.generation?.topic ?? '');
    setQuestions(content.questions.map((q, i) => ({ ...q, pregunta: withoutOwnNumber(q.pregunta, i + 1) })));
    setCount(String(Math.min(MAX_COUNT, Math.max(MIN_COUNT, content.questions.length))));
    setGeneratorOpen(false);
    setJumpToReview(true);
  });
  const review = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!jumpToReview || !review.current) return;
    review.current.scrollIntoView?.({ block: 'start' });
    review.current.focus({ preventScroll: true });
    setJumpToReview(false);
  }, [jumpToReview]);
  const generate = useMutation({
    // A draft grounded on the teacher's files regenerates from the same files.
    mutationFn: () => teacher.quiz({ classId: active!.id, topic: topic.trim() || unit!.title, questions: Number(count), language: locale, ...(draftFileIds.length ? { fileIds: draftFileIds } : {}) }),
    onSuccess: result => { setQuestions(result.questions); setError(''); },
    onError: e => setError(messageForError(e, t('errors.generic'))),
  });
  const publish = useMutation({
    mutationFn: () => teacher.publishQuiz(active!.id, questions, saved.editable ? saved.draftId ?? undefined : undefined),
    onSuccess: result => { void qc.invalidateQueries({ queryKey: ['teacher'] }); navigate(`/docente/quizzes/${result.id}`); },
    onError: e => setError(messageForError(e, t('errors.generic'))),
  });
  const busy = generate.isPending || publish.isPending || saved.save.isPending;
  const from = params.get('from');
  const back = from === 'assistant' ? { to: '/docente/ia', label: t('drafts.parentAssistant') }
    : from === 'activity' ? { to: '/docente/actividades/nueva', label: t('assignWizard.parentActivity') }
    : { to: '/docente/quizzes', label: t('quizGen.title') };
  const draftNotice = !saved.draftId ? null
    : saved.query.isPending ? <p role="status">{t('drafts.loading')}</p>
    : saved.query.isError ? <EmptyState title={t('drafts.unavailableTitle')} text={messageForError(saved.query.error, t('errors.generic'))} />
    : saved.draft?.published ? <EmptyState title={t('drafts.publishedTitle')} text={t('drafts.publishedText')}
        action={<Link className={buttonClass('primary')} to={publishedPath(saved.draft.published)}>{t('drafts.openPublished')}</Link>} />
    : draftProblem ? <EmptyState title={t('drafts.unavailableTitle')} text={t(draftProblem)} />
    : null;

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
  function saveDraft() {
    if (!saved.draft || !active) return;
    const previous = saved.draft.content as QuizDraftContent;
    const content: QuizDraftContent = { ...previous, questions };
    saved.save.mutate({ content, classId: active.id }, {
      onSuccess: () => toast.success(t('drafts.saved')),
      onError: e => setError(messageForError(e, t('errors.generic'))),
    });
  }
  async function startPublish() {
    if (!validateQuizQuestions(questions).ok) return setError(t('quizGen.invalidQuestions'));
    if (await confirm({ title: t('quizGen.confirmTitle'), message: t('quizGen.confirmBody'), confirmLabel: t('quizGen.publish') })) publish.mutate();
  }

  return <TeacherFrame title={t('quizGen.new')} subtitle={t('quizGen.subtitle')} surface
    back={{ ...back, current: t('quizGen.new') }}>
    <QueryState query={classes}>{list => !list.length ? <EmptyState title={t('home.teacher.noClasses')} /> : draftNotice ?? <>
      {!generatorOpen ? <Card><Row justify="space-between" gap={4}>
        <span>{t('quizGen.draftSummary', { topic: topic.trim() || saved.draft?.title || active?.subject || '', count: questions.length })}</span>
        <Button variant="secondary" aria-expanded={false} onClick={() => setGeneratorOpen(true)}>{t('quizGen.generateAgain')}</Button>
      </Row></Card> : <Card id="quiz-generator"><Stack gap={4}>
        {/* Class, topic and count share a row on wide screens; the unit list gets the full width below. */}
        <Grid min={220} gap={4}>
          <Select label={t('assign.class')} disabled={busy} value={active?.id ?? ''}
            onChange={e => { setClassId(e.target.value); setUnit(null); setTopic(''); setQuestions([]); }}
            options={list.map(c => ({ value: c.id, label: `${t(gradeKey(c.grade))} · ${c.group_name} · ${c.subject}` }))} />
          <TextField label={t('quizGen.topic')} value={topic} disabled={busy} onChange={e => setTopic(e.target.value)} />
          <TextField label={t('quizGen.count')} type="number" min={MIN_COUNT} max={MAX_COUNT} value={count} disabled={busy} onChange={e => setCount(e.target.value)} />
        </Grid>
        {active && <CurriculumPicker key={active.id} classId={active.id} value={unit} onChange={setUnit} />}
        <Row gap={3}>
          <Button loading={generate.isPending} disabled={busy} onClick={startGeneration}>{t('quizGen.generate')}</Button>
          {saved.draftId && !!questions.length && <Button variant="ghost" aria-expanded onClick={() => setGeneratorOpen(false)}>{t('quizGen.hideGenerator')}</Button>}
        </Row>
      </Stack></Card>}
      {!!questions.length && <>
        <p ref={review} tabIndex={-1}>{t('quizGen.reviewNote')}</p>
        {saved.draft?.origin === 'assistant' && <Muted>{t('drafts.fromAssistant')}</Muted>}
        {!!draftFileIds.length && <Muted>{t('drafts.fromFiles')}</Muted>}
        {questions.map((q, i) => <Card key={i}><Stack gap={3}>
          <TextArea label={`${t('quizGen.question')} ${i + 1}`} value={q.pregunta} disabled={busy} onChange={e => update(i, { pregunta: e.target.value })} />
          {q.opciones.map((option, j) => <TextField key={j} label={`${t('quizGen.question')} ${i + 1} · ${t('quizGen.option')} ${j + 1}`} value={option} disabled={busy}
            onChange={e => { const opciones = [...q.opciones]; opciones[j] = e.target.value; update(i, { opciones, respuesta: q.respuesta === option ? e.target.value : q.respuesta }); }} />)}
          <Select label={`${t('quizGen.question')} ${i + 1} · ${t('quizGen.answerKey')}`} value={q.respuesta} disabled={busy}
            options={q.opciones.map(option => ({ value: option, label: option }))} onChange={e => update(i, { respuesta: e.target.value })} />
          <TextArea label={`${t('quizGen.question')} ${i + 1} · ${t('quizGen.explanation')}`} value={q.explicacion} disabled={busy} onChange={e => update(i, { explicacion: e.target.value })} />
        </Stack></Card>)}
        <div>
          {saved.editable && <Button variant="secondary" loading={saved.save.isPending} disabled={busy} onClick={saveDraft}>{t('drafts.save')}</Button>}
          <Button loading={publish.isPending} disabled={busy} onClick={() => void startPublish()}>{t('quizGen.publish')}</Button>
        </div>
      </>}
      <FormError>{error}</FormError>
    </>}</QueryState>
  </TeacherFrame>;
}
