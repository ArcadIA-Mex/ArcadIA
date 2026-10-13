import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { messageForError } from '@/api';
import type { AssignmentReview, CriterionScore, ReviewSubmission } from '@/api/proposed';
import { review } from '@/api/proposed';
import { formatDateTime, useI18n } from '@/i18n';
import { Badge, Button, Card, CardHeader, FormError, Muted, Row, Stack, TextArea, TextField, useToast } from '@/ui';
import { STATUS_TONE } from './reviewStatus';
import styles from './review.module.css';

/**
 * Review one submission (US-03). The parent keys this by submission and saved state,
 * so the form resets when another submission opens or the server copy changes.
 */
export function SubmissionPanel({
  data,
  submission,
  onClose,
}: {
  data: AssignmentReview;
  submission: ReviewSubmission;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { assignment } = data;
  const r = submission.review;
  const maxBonus = Math.round(assignment.max_score * (1 - data.ai_draft_cap));

  const [score, setScore] = useState(String(r.score ?? ''));
  const [bonus, setBonus] = useState(String(r.bonus_points));
  const [feedback, setFeedback] = useState(r.feedback ?? '');
  const [criteria, setCriteria] = useState<CriterionScore[] | null>(r.criteria);
  const [error, setError] = useState<string | null>(null);

  const history = useQuery({ queryKey: ['review-history', submission.id], queryFn: () => review.history(submission.id) });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['review', assignment.id] });
    void qc.invalidateQueries({ queryKey: ['review-history', submission.id] });
    void qc.invalidateQueries({ queryKey: ['teacher', 'assignments'] });
  };

  const baseScore = criteria ? criteria.reduce((s, c) => s + (c.score || 0), 0) : Number(score);
  const bonusNum = Number(bonus) || 0;
  const final = (Number.isFinite(baseScore) ? baseScore : 0) + bonusNum;

  const approve = useMutation({
    mutationFn: () => review.approve(submission.id, { score: baseScore, bonus_points: bonusNum, feedback: feedback.trim(), criteria: criteria ?? undefined }),
    onSuccess: () => {
      toast.success(t('review.approved'));
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const release = useMutation({
    mutationFn: () => review.release(submission.id),
    onSuccess: () => {
      toast.success(t('review.released'));
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  function onApprove() {
    if (!Number.isFinite(baseScore) || baseScore < 0 || baseScore + bonusNum > assignment.max_score) {
      return setError(t('review.scoreInvalid', { max: assignment.max_score }));
    }
    if (bonusNum < 0 || bonusNum > maxBonus) return setError(t('review.bonusInvalid', { max: maxBonus }));
    setError(null);
    approve.mutate();
  }

  const name = `${submission.nombre} ${submission.apellido}`;

  return (
    <Card className={styles.panel} aria-label={t('review.panelTitle', { name })}>
      <CardHeader
        title={name}
        action={
          <Button variant="ghost" size="sm" onClick={onClose} aria-label={t('ui.close')}>
            <X size={16} />
          </Button>
        }
      />
      <Row gap={2}>
        <Badge tone={STATUS_TONE[r.status]}>{t(`reviewStatus.${r.status}`)}</Badge>
        <Muted>{formatDateTime(submission.submitted_at, locale)}</Muted>
      </Row>

      {assignment.assignment_type === 'qa' && submission.answers ? (
        <ol className={styles.answers}>
          {assignment.questions.map((q, i) => {
            const a = submission.answers?.[i] ?? '';
            const objective = q.type === 'mcq' || q.type === 'true_false' || q.type === 'fill_blank';
            const correct = objective && a.trim().toLowerCase() === (q.answer ?? '').trim().toLowerCase();
            return (
              <li key={i} className={styles.answer}>
                <span className={styles.qText}>
                  {i + 1}. {q.text}
                </span>
                <span className={styles.studentAnswer}>{a || <em>{t('review.noAnswer')}</em>}</span>
                {objective && (
                  <span className={correct ? styles.right : styles.wrong}>
                    {correct ? t('work.correct') : t('review.correctAnswer', { answer: q.answer ?? '—' })}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={styles.studentAnswer}>{submission.content}</p>
      )}

      {r.original_ai_score !== null && (
        <div className={styles.draftBox}>
          <strong>{t('review.aiDraft', { score: r.original_ai_score, max: assignment.max_score })}</strong>
          <Muted>{t('review.aiCapNote', { pct: Math.round(data.ai_draft_cap * 100) })}</Muted>
        </div>
      )}

      {criteria ? (
        <Stack gap={3}>
          <h3>{t('review.criteria')}</h3>
          <ul className={styles.criteria}>
            {criteria.map((c, i) => (
              <li key={c.criterion_id} className={styles.criterion}>
                <span>
                  <strong>{c.name}</strong>
                </span>
                <TextField
                  label={`${c.name} (${c.max_points})`}
                  type="number"
                  min={0}
                  max={c.max_points}
                  value={c.score}
                  onChange={(e) =>
                    setCriteria((list) =>
                      list?.map((x, j) => (j === i ? { ...x, score: Math.min(x.max_points, Math.max(0, Number(e.target.value) || 0)) } : x)) ?? null,
                    )
                  }
                />
                <TextArea
                  label={`${c.name}: ${t('review.feedback')}`}
                  hideLabel
                  rows={2}
                  value={c.comment}
                  onChange={(e) => setCriteria((list) => list?.map((x, j) => (j === i ? { ...x, comment: e.target.value } : x)) ?? null)}
                />
              </li>
            ))}
          </ul>
        </Stack>
      ) : null}

      <div className={styles.scores}>
        <TextField
          label={t('review.score')}
          type="number"
          min={0}
          max={assignment.max_score}
          value={criteria ? String(baseScore) : score}
          readOnly={!!criteria}
          onChange={(e) => setScore(e.target.value)}
        />
        <TextField
          label={t('review.bonus', { max: maxBonus })}
          type="number"
          min={0}
          max={maxBonus}
          value={bonus}
          onChange={(e) => setBonus(e.target.value)}
        />
      </div>
      <p className={styles.final}>{t('review.finalScore', { score: final, max: assignment.max_score })}</p>

      <TextArea label={t('review.feedback')} rows={4} value={feedback} onChange={(e) => setFeedback(e.target.value)} />

      <FormError>{error}</FormError>

      <Row gap={2}>
        <Button variant={r.status === 'approved' || r.status === 'released' ? 'secondary' : 'primary'} onClick={onApprove} loading={approve.isPending}>
          {r.status === 'approved' || r.status === 'released' ? t('review.saveApproved') : t('review.approve')}
        </Button>
        {r.status === 'approved' && (
          <Button onClick={() => release.mutate()} loading={release.isPending}>
            {t('review.release')}
          </Button>
        )}
      </Row>
      {r.status === 'released' && r.released_at && <Muted>{t('review.releasedAt', { date: formatDateTime(r.released_at, locale) })}</Muted>}
      <Muted>{t('review.draftsNever')}</Muted>

      <Stack gap={2}>
        <h3>{t('review.history')}</h3>
        {history.data && history.data.length > 0 ? (
          <ul className={styles.history}>
            {history.data.map((h) => (
              <li key={h.id}>
                <span>
                  <strong>{t(`review.action.${h.action}`)}</strong> · {h.actor_name}
                  {h.old_score !== null && h.new_score !== null && h.old_score !== h.new_score
                    ? ` · ${t('review.historyScore', { old: h.old_score, new: h.new_score })}`
                    : h.new_score !== null && h.action === 'ai_draft'
                      ? ` · ${h.new_score}`
                      : ''}
                  {h.note ? ` · ${h.note}` : ''}
                </span>
                <span>{formatDateTime(h.at, locale)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Muted>{t('review.historyEmpty')}</Muted>
        )}
      </Stack>
    </Card>
  );
}
