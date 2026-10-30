import { SubmissionPreview } from '@/features/work/SubmissionPreview';
import styles from './review.module.css';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { messageForError, teacher } from '@/api';
import type { AssignmentSubmissionsResponse } from '@/api';
import { useI18n } from '@/i18n';
import { parseAnswers } from '@/lib/submission';
import { Badge, Button, Card, CardHeader, EmptyState, FormError, Muted, QueryState, RichText, Stack, TextArea, TextField, useConfirm, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';

type Submission = AssignmentSubmissionsResponse['submissions'][number];

/** Existing API's explicit teacher review-and-release workflow. No invented approval states. */
export function ReviewPage() {
  const { id = '' } = useParams();
  const { t, locale } = useI18n();
  const [params] = useSearchParams();
  const fromAssessments = params.get('from') === 'assessments';
  const detail = useQuery({ queryKey: ['teacher', 'assignment-submissions', id], queryFn: () => teacher.assignmentSubmissions(id), refetchInterval: query => query.state.data?.assignment.rubric && query.state.data?.submissions.some(s => !s.released && s.status === 'pending' && (s.grading_attempts ?? 0) < 3) ? 5000 : false });
  return <TeacherFrame surface title={detail.data?.assignment.title ?? t('assign.title')}
    subtitle={detail.data ? `${detail.data.assignment.subject} · ${detail.data.assignment.group_name}` : undefined}
    back={{ to: fromAssessments ? '/docente/calificar' : '/docente/tareas', label: fromAssessments ? (locale === 'es' ? 'Calificar' : 'Assessments') : t('review.back'), current: detail.data?.assignment.title ?? t('assign.title') }}>
    <QueryState query={detail}>{d => <>
      <Card>
        <CardHeader title={locale === 'es' ? 'Instrucciones' : 'Instructions'} />
        <RichText text={d.assignment.instructions} />
      </Card>
      <Regrade id={id} rubric={d.assignment.rubric} max={d.assignment.max_score} />
      {!d.submissions.length && <EmptyState title={t('review.empty')} />}
      {d.submissions.map(s => <SubmissionCard key={`${s.id}:${s.released}:${s.score}:${s.ai_score}:${s.feedback}:${s.extra_credit}`} assignment={d.assignment} submission={s} />)}
    </>}</QueryState>
  </TeacherFrame>;
}

function Regrade({ id, rubric, max }: { id: string; rubric: string | null; max: number }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();

  const grade = useMutation({
    mutationFn: () => teacher.aiGradeAssignment(id, rubric ?? '', max),
    onSuccess: () => { toast.success(t('review.aiGrade')); void qc.invalidateQueries({ queryKey: ['teacher'] }); },
    onError: err => toast.error(messageForError(err, t('errors.generic'))),
  });
  return rubric ? <div><Button variant="secondary" loading={grade.isPending} onClick={() => grade.mutate()}>{t('review.aiGrade')}</Button></div> : null;
}

function SubmissionCard({ assignment, submission: s }: { assignment: AssignmentSubmissionsResponse['assignment']; submission: Submission }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [score, setScore] = useState(String(s.score != null ? s.score - (s.extra_credit ?? 0) : s.ai_score ?? ''));
  const [extraCredit, setExtraCredit] = useState(String(s.extra_credit ?? 0));
  const [feedback, setFeedback] = useState(s.feedback ?? s.ai_feedback ?? '');
  const [error, setError] = useState<string | null>(null);
  const answers = parseAnswers(s.content);
  const release = useMutation({
    mutationFn: () => teacher.confirmSubmission(s.id, { score: Number(score), extraCredit: Number(extraCredit), feedback: feedback.trim() }),
    onSuccess: () => { toast.success(t('review.released')); void qc.invalidateQueries({ queryKey: ['teacher'] }); },
    onError: err => setError(messageForError(err, t('errors.generic'))),
  });
  async function publish() {
    if (!score.trim() || !Number.isFinite(Number(score)) || Number(score) < 0 || Number(score) > assignment.max_score) {
      setError(t('review.scoreInvalid', { max: assignment.max_score })); return;
    }
    if (!extraCredit.trim() || !Number.isFinite(Number(extraCredit)) || Number(extraCredit) < 0 || Number(extraCredit) > 100) { setError(locale === 'es' ? 'Crédito extra: usa entre 0 y 100 puntos.' : 'Extra credit must be between 0 and 100 points.'); return; }
    setError(null);
    if (await confirm({ title: t('mvp.release'), message: t('mvp.releaseBody'), confirmLabel: t('mvp.release') })) release.mutate();
  }
  return <Card aria-label={t('review.panelTitle', { name: `${s.nombre} ${s.apellido}` })}><Stack gap={3}>
    <CardHeader title={`${s.nombre} ${s.apellido}`} action={<Badge tone={s.released ? 'success' : 'info'}>{t(s.released ? 'reviewStatus.released' : s.ai_score !== null ? 'reviewStatus.draft' : 'reviewStatus.ungraded')}</Badge>} />
    <div className={styles.workspace}><div className={styles.work}>
    {assignment.assignment_type === 'upload' ? <Stack gap={3}>
      <h3>{locale === 'es' ? 'Archivo entregado' : 'Submitted file'}</h3>
      {s.filename ? <SubmissionPreview id={s.id} filename={s.filename} /> : <Muted>{locale === 'es' ? 'No hay un archivo disponible para esta entrega.' : 'No file is available for this submission.'}</Muted>}
      {s.content.trim() && <section><h4>{locale === 'es' ? 'Comentario del estudiante' : 'Student comment'}</h4><RichText text={s.content} /></section>}
    </Stack> : <Stack gap={3}>
      <h3>{locale === 'es' ? 'Respuestas del estudiante' : 'Student answers'}</h3>
      {assignment.questions.length > 0 ? <ol className={styles.answers}>{assignment.questions.map((q, i) => <li key={i}>
        <strong>{q.text}</strong>
        {q.options && <ul className={styles.options}>{q.options.map((option, j) => <li key={j}>{option}</li>)}</ul>}
        <p className={styles.studentAnswer}><strong>{locale === 'es' ? 'Respuesta:' : 'Answer:'}</strong> {answers?.[i]?.trim() || (assignment.questions.length === 1 && !answers ? s.content.trim() : '') || (locale === 'es' ? 'Sin respuesta' : 'No answer')}</p>
      </li>)}</ol> : <RichText text={s.content || (locale === 'es' ? 'Sin respuesta' : 'No answer')} />}
      {!answers && assignment.questions.length > 1 && s.content.trim() && <section><h4>{locale === 'es' ? 'Respuesta escrita' : 'Written response'}</h4><RichText text={s.content} /></section>}
    </Stack>}
    </div><aside className={styles.review}>
    {s.grading_error && <FormError>{s.grading_error}</FormError>}
    {assignment.assignment_type === 'upload' && !assignment.rubric && s.ai_score === null && !s.grading_error && <Muted>{locale === 'es' ? 'No hay calificación de IA: esta tarea no tiene una rúbrica cargada. Las tareas con entrega de archivo necesitan una rúbrica para generar un borrador.' : 'No AI grade is available: this assignment has no uploaded rubric. File assignments need a rubric before AI can draft a grade.'}</Muted>}
    {!s.released && s.status === 'pending' && assignment.rubric && !s.grading_error && <Muted>{locale === 'es' ? 'La IA está preparando una calificación para revisión.' : 'AI grading is queued or in progress.'}</Muted>}
    {s.ai_score !== null && <section className={styles.aiFeedback}><strong>{locale === 'es' ? 'Evaluación de IA' : 'AI assessment'}</strong><Muted>{t('mvp.draft', { score: s.ai_score })}</Muted>{s.ai_feedback && <RichText text={s.ai_feedback} />}</section>}
    <TextField type="number" min={0} max={assignment.max_score} step={1} label={t('mvp.score', { max: assignment.max_score })} value={score} onChange={e => setScore(e.target.value)} />
    <TextField type="number" min={0} max={100} step={0.5} label={locale === 'es' ? 'Crédito extra (puntos)' : 'Extra credit (points)'} value={extraCredit} onChange={event => setExtraCredit(event.target.value)} />
    <Muted>{locale === 'es' ? 'Calificación final' : 'Final score'}: {score.trim() && Number.isFinite(Number(score)) && Number.isFinite(Number(extraCredit)) ? Number(score) + Number(extraCredit) : '—'} / {assignment.max_score}</Muted>
    <TextArea label={t('review.feedback')} value={feedback} onChange={e => setFeedback(e.target.value)} />
    <FormError>{error}</FormError>
    <div><Button loading={release.isPending} onClick={publish}>{t('mvp.release')}</Button></div>
    </aside></div>
  </Stack></Card>;
}
