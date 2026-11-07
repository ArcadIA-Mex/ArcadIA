import { useState } from 'react';
import { messageForError, teacher } from '@/api';
import { useI18n } from '@/i18n';
import { Button, Card, FormError, Muted, Stack } from '@/ui';

import type { RubricPlan } from '@/api/rubric';
export type { RubricPlan } from '@/api/rubric';
export function RubricInterpreter({ source, maxScore, value, onInterpret, onConfirm, disabled = false, lowConfidence = false }: {
  source: string; maxScore: number; value: RubricPlan | null;
  onInterpret?: () => void; onConfirm: (plan: RubricPlan) => void | Promise<void>; disabled?: boolean; lowConfidence?: boolean;
}) {
  const { t } = useI18n();

  // The "I checked the original" box applies to one rubric text, so it clears when the text or confidence changes.
  const reviewKey = `${lowConfidence}:${source}`;
  const [checkedKey, setCheckedKey] = useState<string | null>(null);
  const checkedOriginal = checkedKey === reviewKey;
  const needsReview = lowConfidence && !checkedOriginal;
  const [draft, setDraft] = useState<RubricPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const validSource = (plan: RubricPlan | null) => plan?.source === source.trim() && plan.maxScore === maxScore;
  const current = validSource(draft) ? draft : validSource(value) ? value : null;
  const confirmed = !!current && validSource(value) && JSON.stringify(current) === JSON.stringify(value);
  const scoringIncomplete = current && current.mode !== 'holistic' && (
    current.criteria.some(c => c.maxPoints === null || c.maxPoints <= 0 || (current.mode === 'levels' && (!c.levels.length || c.levels.some(l => l.points === null))))
    || Math.abs(current.criteria.reduce((sum, c) => sum + (c.maxPoints ?? 0), 0) - (current.mode === 'weighted' ? 100 : maxScore)) > 0.001
  );

  async function interpret() {
    if (current || busy || disabled) return;
    onInterpret?.();
    setDraft(null);
    setBusy(true); setError('');
    try { setDraft(await teacher.interpretRubric(source.trim(), maxScore)); }
    catch (error) { setError(messageForError(error, t('gradingInterpretError'))); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (!current || needsReview || disabled) return;
    setBusy(true); setError('');
    try { await onConfirm(current); }
    catch (error) { setError(messageForError(error, t('gradingSaveError'))); }
    finally { setBusy(false); }
  }
  if (!source.trim()) return null;
  return <Card><Stack gap={3}>
    <strong>{t('gradingEvaluationTitle')}</strong>
    {lowConfidence && <div role="alert"><p>{t('rubric_uncertain')}</p><label><input type="checkbox" checked={checkedOriginal} onChange={e=>setCheckedKey(e.target.checked ? reviewKey : null)} />{t('rubric_checked')}</label></div>}
    <Muted>{t('gradingEvaluationHelp')}</Muted>
    <Button variant="secondary" disabled={disabled || !!current} loading={busy} onClick={() => void interpret()}>{t('gradingInterpret')}</Button>
    {confirmed && <p role="status">{t('gradingConfirmed')}</p>}
    {current && <>
      <strong>{t(`gradingMode_${current.mode}`)}</strong>
      {current.criteria.map(criterion => <div key={criterion.id}>
        <strong>{criterion.label}{criterion.maxPoints === null ? '' : ` · ${criterion.maxPoints}${current.mode === 'weighted' ? '%' : t('gradingPointsSuffix')}`}</strong>
        <blockquote>{criterion.source}</blockquote>
        {criterion.levels.length > 0 && <ul>{criterion.levels.map(level => <li key={level.label}>{level.label}: {level.description} {level.points === null ? (t('gradingUnmapped')) : `(${level.points})`}</li>)}</ul>}
      </div>)}
      {current.rules.map(rule => <p key={rule.id}>{rule.condition} · {rule.kind === 'cap' ? (t('gradingCap')) : (t('gradingDeduction'))}: {rule.points}<br />{rule.source}</p>)}
      {!!current.questions.length && <div role="alert"><strong>{t('gradingClarify')}</strong><ul>{current.questions.map((question, index) => <li key={index}>{question}</li>)}</ul></div>}
      {scoringIncomplete && <FormError>{t('gradingIncomplete')}</FormError>}
      <Button disabled={disabled || needsReview || !!scoringIncomplete || current.questions.length > 0 || confirmed} loading={busy} onClick={() => void confirm()}>{t('gradingConfirm')}</Button>
    </>}
    <FormError>{error}</FormError>
  </Stack></Card>;
}
