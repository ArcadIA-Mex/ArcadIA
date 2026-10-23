import { RubricDraft } from '@/features/teacher/GradingPage';
import { FileDownload } from '@/features/work/FileDownload';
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
  const detail = useQuery({ queryKey: ['teacher', 'assignment-submissions', id], queryFn: () => teacher.assignmentSubmissions(id) });
  return <TeacherFrame surface title={detail.data?.assignment.title ?? t('assign.title')}
    subtitle={detail.data ? `${detail.data.assignment.subject} · ${detail.data.assignment.group_name}` : undefined}
    back={{ to: fromAssessments ? '/docente/calificar' : '/docente/tareas', label: fromAssessments ? (locale === 'es' ? 'Evaluaciones' : 'Assessments') : t('review.back'), current: detail.data?.assignment.title ?? t('assign.title') }}>
    <QueryState query={detail}>{d => <>
      <Card><RichText text={d.assignment.instructions} /></Card>
      <RubricDraft />
      {d.assignment.assignment_type !== 'upload' && <Regrade id={id} rubric={d.assignment.rubric} max={d.assignment.max_score} />}
      {!d.submissions.length && <EmptyState title={t('review.empty')} />}
      {d.submissions.map(s => <SubmissionCard key={`${s.id}:${s.released}:${s.score}:${s.ai_score}:${s.feedback}`} assignment={d.assignment} submission={s} />)}
    </>}</QueryState>
  </TeacherFrame>;
}

function Regrade({ id, rubric, max }: { id: string; rubric: string | null; max: number }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [criteria, setCriteria] = useState(rubric ?? '');
  const grade = useMutation({
    mutationFn: () => teacher.aiGradeAssignment(id, criteria.trim(), max),
    onSuccess: () => { toast.success(t('review.aiGrade')); void qc.invalidateQueries({ queryKey: ['teacher'] }); },
    onError: err => toast.error(messageForError(err, t('errors.generic'))),
  });
  return <Card><Stack gap={3}>
    <TextArea label={t('mvp.rubric')} value={criteria} onChange={e => setCriteria(e.target.value)} />
    <div><Button variant="secondary" disabled={!criteria.trim()} loading={grade.isPending} onClick={() => grade.mutate()}>{t('review.aiGrade')}</Button></div>
  </Stack></Card>;
}

function SubmissionCard({ assignment, submission: s }: { assignment: AssignmentSubmissionsResponse['assignment']; submission: Submission }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [score, setScore] = useState(String(s.score ?? s.ai_score ?? ''));
  const [feedback, setFeedback] = useState(s.feedback ?? s.ai_feedback ?? '');
  const [error, setError] = useState<string | null>(null);
  const answers = parseAnswers(s.content);
  const release = useMutation({
    mutationFn: () => teacher.confirmSubmission(s.id, { score: Number(score), feedback: feedback.trim() }),
    onSuccess: () => { toast.success(t('review.released')); void qc.invalidateQueries({ queryKey: ['teacher'] }); },
    onError: err => setError(messageForError(err, t('errors.generic'))),
  });
  async function publish() {
    if (!score.trim() || !Number.isFinite(Number(score)) || Number(score) < 0 || Number(score) > assignment.max_score) {
      setError(t('review.scoreInvalid', { max: assignment.max_score })); return;
    }
    setError(null);
    if (await confirm({ title: t('mvp.release'), message: t('mvp.releaseBody'), confirmLabel: t('mvp.release') })) release.mutate();
  }
  return <Card aria-label={t('review.panelTitle', { name: `${s.nombre} ${s.apellido}` })}><Stack gap={3}>
    <CardHeader title={`${s.nombre} ${s.apellido}`} action={<Badge tone={s.released ? 'success' : 'info'}>{t(s.released ? 'reviewStatus.released' : s.ai_score !== null ? 'reviewStatus.draft' : 'reviewStatus.ungraded')}</Badge>} />
    {answers ? <ol>{assignment.questions.map((q, i) => <li key={i}><strong>{q.text}</strong><p>{answers[i] ?? '—'}</p></li>)}</ol> : <RichText text={s.content} />}
    {s.filename && <FileDownload filename={s.filename} load={() => teacher.submissionFile(s.id)} />}
    {s.ai_score !== null && <Muted>{t('mvp.draft', { score: s.ai_score })}</Muted>}
    <TextField type="number" min={0} max={assignment.max_score} step={1} label={t('mvp.score', { max: assignment.max_score })} value={score} onChange={e => setScore(e.target.value)} />
    <TextArea label={t('review.feedback')} value={feedback} onChange={e => setFeedback(e.target.value)} />
    <FormError>{error}</FormError>
    <div><Button loading={release.isPending} onClick={publish}>{t('mvp.release')}</Button></div>
  </Stack></Card>;
}
