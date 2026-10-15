import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { StudentAssignmentDetail } from '@/api';
import { messageForError, student } from '@/api';
import { batch } from '@/api/proposed';
import { FileDrop } from '@/features/files/FileDrop';
import { uploadFile } from '@/features/files/useUpload';
import type { StudentResultExtras } from '@/api/proposed';
import { formatDate, formatDateTime, useI18n } from '@/i18n';
import { storage } from '@/lib/storage';
import { MVP_MODE } from '@/lib/env';
import { useAuth } from '@/auth';
import { parseAnswers } from '@/lib/submission';
import { BackLink, Badge, Button, Card, CardHeader, FormError, Muted, PageHeader, QueryState, RichText, Stack, TextArea, useConfirm, useToast } from '@/ui';
import { AnswerInput } from './AnswerInput';
import styles from './work.module.css';

type Detail = StudentAssignmentDetail & StudentResultExtras;

export function StudentAssignmentPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const detail = useQuery({ queryKey: ['student', 'assignment', id], queryFn: () => student.assignment(id) as Promise<Detail> });

  return (
    <Stack>
      <BackLink to="/estudiante/trabajo">{t('work.back')}</BackLink>
      <QueryState query={detail}>{(d) => (d.submission_id ? <Submitted detail={d} /> : <AnswerForm key={d.id} detail={d} />)}</QueryState>
    </Stack>
  );
}

function Header({ d }: { d: Detail }) {
  const { t, locale } = useI18n();
  return (
    <PageHeader
      overline={`${d.subject} · ${d.teacher_nombre} ${d.teacher_apellido}`}
      title={d.title}
      subtitle={d.due_at ? t('work.due', { date: formatDate(d.due_at, locale, { dateStyle: 'long' }) }) : undefined}
    />
  );
}

function AnswerForm({ detail: d }: { detail: Detail }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const isQa = d.assignment_type === 'qa' && d.questions.length > 0;
  const draftKey = `arcadia.draft.${user?.schoolId}.${user?.id}.${d.id}`;
  const [answers, setAnswers] = useState<string[]>(() => {
    const saved = storage.getJson<string[]>(draftKey);
    return d.questions.map((_, i) => typeof saved?.[i] === 'string' ? saved[i]! : '');
  });
  const [content, setContent] = useState(() => storage.get(`${draftKey}.text`) ?? '');
  const [error, setError] = useState<string | null>(null);

  // Keep an unsent draft in this browser so a refresh doesn't lose the student's work.
  useEffect(() => {
    storage.set(draftKey, JSON.stringify(answers));
    storage.set(`${draftKey}.text`, content);
  }, [answers, content, draftKey]);

  const submit = useMutation({
    mutationFn: () => student.submitAssignment(d.id, isQa ? { answers: answers.map((a) => a.trim()) } : { content: content.trim() }),
    onSuccess: () => {
      storage.remove(draftKey, `${draftKey}.text`);
      toast.success(t('work.submitted'));
      void qc.invalidateQueries({ queryKey: ['student'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  async function onSubmit() {
    const missing = isQa ? answers.filter((a) => !a.trim()).length : content.trim() ? 0 : 1;
    if ((isQa && missing === answers.length) || (!isQa && missing)) return setError(t('work.empty_answers'));
    setError(null);
    const ok = await confirm({
      title: t('work.submitTitle'),
      message: isQa && missing ? t('work.submitBodyMissing', { n: missing }) : t('work.submitBody'),
      confirmLabel: t('work.submit'),
    });
    if (ok) submit.mutate();
  }

  return (
    <>
      <Header d={d} />
      <Card>
        <CardHeader title={t('work.instructions')} />
        <RichText text={d.instructions} />
      </Card>
      {isQa ? (
        <ol className={styles.questions}>
          {d.questions.map((q, i) => (
            <li key={i} className={styles.question}>
              <div className={styles.qHead}>
                <span>
                  {i + 1}. {q.text}
                </span>
                {q.points ? <Muted className="tabular">{t('work.points', { n: q.points })}</Muted> : null}
              </div>
              <AnswerInput index={i} question={q} value={answers[i] ?? ''} onChange={(v) => setAnswers((all) => all.map((a, j) => (j === i ? v : a)))} />
            </li>
          ))}
        </ol>
      ) : (
        <TextArea label={t('work.comprehensionLabel')} placeholder={t('work.comprehensionPh')} rows={12} value={content} onChange={(e) => setContent(e.target.value)} />
      )}
      <FormError>{error}</FormError>
      <div>
        <Button onClick={onSubmit} loading={submit.isPending}>
          {submit.isPending ? t('work.submitting') : t('work.submit')}
        </Button>
      </div>
      {!MVP_MODE && <FileSubmission assignmentId={d.id} />}
    </>
  );
}

/** US-01: a student can hand in a photo or document instead of typing. */
function FileSubmission({ assignmentId }: { assignmentId: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [pct, setPct] = useState<number | null>(null);

  async function onFiles([file]: File[]) {
    if (!file) return;
    const ok = await confirm({ title: t('studentUpload.confirmTitle', { file: file.name }), message: t('studentUpload.confirmBody'), confirmLabel: t('work.submit') });
    if (!ok) return;
    setPct(0);
    try {
      const rec = await uploadFile(file, 'submission', { onProgress: (p) => setPct(p.total ? p.loaded / p.total : 0) });
      await batch.studentUpload(assignmentId, rec.id);
      toast.success(t('studentUpload.submitted'));
      void qc.invalidateQueries({ queryKey: ['student'] });
    } catch (err) {
      toast.error(messageForError(err, t('files.failed')));
    } finally {
      setPct(null);
    }
  }

  return (
    <Card>
      <CardHeader title={t('studentUpload.title')} />
      <FileDrop
        label={pct !== null ? t('studentUpload.uploading', { pct: `${Math.round(pct * 100)}%` }) : t('studentUpload.drop')}
        hint={t('studentUpload.hint')}
        accept=".pdf,.jpg,.jpeg,.png,.docx"
        maxBytes={10 * 1024 * 1024}
        disabled={pct !== null}
        onFiles={onFiles}
        onReject={(m) => toast.error(m)}
      />
    </Card>
  );
}

function Submitted({ detail: d }: { detail: Detail }) {
  const { t, locale } = useI18n();
  const answers = parseAnswers(d.content);
  const released = d.status === 'graded' && d.score !== null;
  const total = (d.score ?? 0) + (d.bonus_points ?? 0);

  return (
    <>
      <Header d={d} />
      {released ? (
        <Card>
          <div className={styles.result}>
            <CardHeader title={t('work.resultTitle')} action={<Badge tone="success">{t('reviewStatus.released')}</Badge>} />
            <p className={styles.bigScore}>{t('work.score', { score: total, max: d.max_score })}</p>
            {d.bonus_points ? <Muted>{t('work.bonus', { n: d.bonus_points })}</Muted> : null}
            {d.feedback && (
              <Stack gap={2}>
                <h3>{t('work.feedback')}</h3>
                <RichText text={d.feedback} />
              </Stack>
            )}
            {d.criteria && d.criteria.length > 0 && (
              <Stack gap={2}>
                <h3>{t('work.breakdown')}</h3>
                <ul className={styles.criteria}>
                  {d.criteria.map((c) => (
                    <li key={c.criterion_id}>
                      <div>
                        <span>{c.name}</span>
                        <span className="tabular">{t('review.criterionScore', { score: c.score, max: c.max_points })}</span>
                      </div>
                      {c.comment && <Muted>{c.comment}</Muted>}
                    </li>
                  ))}
                </ul>
              </Stack>
            )}
          </div>
        </Card>
      ) : (
        <Card className={styles.pending}>
          <CardHeader title={t('work.pendingTitle')} action={<Badge tone="info">{t('work.pendingReview')}</Badge>} />
          <Muted>{t('work.pendingText')}</Muted>
          {d.submitted_at && <Muted>{t('work.submittedOn', { date: formatDateTime(d.submitted_at, locale) })}</Muted>}
        </Card>
      )}

      <Card>
        <CardHeader title={t('work.yourAnswers')} />
        {answers ? (
          <ol className={styles.questions}>
            {d.questions.map((q, i) => {
              const given = answers[i] ?? '';
              const objective = released && q.answer !== undefined && (q.type === 'mcq' || q.type === 'true_false' || q.type === 'fill_blank');
              const correct = objective && given.trim().toLowerCase() === (q.answer ?? '').trim().toLowerCase();
              return (
                <li key={i}>
                  <Stack gap={2}>
                    <strong>
                      {i + 1}. {q.text}
                    </strong>
                    <span className={styles.given}>{given || '—'}</span>
                    {objective && <span className={correct ? styles.right : styles.wrong}>{correct ? t('work.correct') : t('work.incorrect', { answer: q.answer ?? '' })}</span>}
                  </Stack>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className={styles.given}>{d.content}</p>
        )}
      </Card>
    </>
  );
}
