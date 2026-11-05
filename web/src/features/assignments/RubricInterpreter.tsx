import { useState } from 'react';
import { post } from '@/api/client';
import { messageForError } from '@/api';
import { useI18n } from '@/i18n';
import { Button, Card, FormError, Muted, Stack } from '@/ui';

import type { RubricPlan } from '@/api/rubric';
export type { RubricPlan } from '@/api/rubric';
export function RubricInterpreter({ source, maxScore, value, onInterpret, onConfirm, disabled = false }: {
  source: string; maxScore: number; value: RubricPlan | null;
  onInterpret?: () => void; onConfirm: (plan: RubricPlan) => void | Promise<void>; disabled?: boolean;
}) {
  const { locale } = useI18n();
  const es = locale === 'es';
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
  const modeNames = es ? { points: 'Criterios con puntos', weighted: 'Criterios ponderados', levels: 'Niveles de desempeño', holistic: 'Evaluación global' } : { points: 'Point-based criteria', weighted: 'Weighted criteria', levels: 'Performance levels', holistic: 'Holistic assessment' };
  async function interpret() {
    if (current || busy || disabled) return;
    onInterpret?.();
    setDraft(null);
    setBusy(true); setError('');
    try { setDraft(await post<RubricPlan>('/api/teacher/assignments/rubric/interpret', { source: source.trim(), maxScore })); }
    catch (error) { setError(messageForError(error, es ? 'No se pudo interpretar la rúbrica.' : 'Could not interpret rubric.')); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (!current) return;
    setBusy(true); setError('');
    try { await onConfirm(current); }
    catch (error) { setError(messageForError(error, es ? 'No se pudo guardar.' : 'Could not save.')); }
    finally { setBusy(false); }
  }
  if (!source.trim()) return null;
  return <Card><Stack gap={3}>
    <strong>{es ? 'Cómo se evaluará esta rúbrica' : 'How this rubric will be evaluated'}</strong>
    <Muted>{es ? 'Revisa los criterios, puntos y reglas antes de confirmar. Para corregirlos, edita la rúbrica original y vuelve a interpretarla.' : 'Review the criteria, points and rules before confirming. To correct them, edit the original rubric and interpret it again.'}</Muted>
    <Button variant="secondary" disabled={disabled || !!current} loading={busy} onClick={() => void interpret()}>{es ? 'Interpretar rúbrica' : 'Interpret rubric'}</Button>
    {confirmed && <p role="status">{es ? 'Interpretación confirmada.' : 'Interpretation confirmed.'}</p>}
    {current && <>
      <strong>{modeNames[current.mode]}</strong>
      {current.criteria.map(criterion => <div key={criterion.id}>
        <strong>{criterion.label}{criterion.maxPoints === null ? '' : ` · ${criterion.maxPoints}${current.mode === 'weighted' ? '%' : es ? ' puntos' : ' points'}`}</strong>
        <blockquote>{criterion.source}</blockquote>
        {criterion.levels.length > 0 && <ul>{criterion.levels.map(level => <li key={level.label}>{level.label}: {level.description} {level.points === null ? (es ? '(sin equivalencia numérica)' : '(no numeric mapping)') : `(${level.points})`}</li>)}</ul>}
      </div>)}
      {current.rules.map(rule => <p key={rule.id}>{rule.condition} · {rule.kind === 'cap' ? (es ? 'Máximo' : 'Cap') : (es ? 'Descuento' : 'Deduction')}: {rule.points}<br />{rule.source}</p>)}
      {!!current.questions.length && <div role="alert"><strong>{es ? 'Aclara estas reglas en la rúbrica y vuelve a interpretarla:' : 'Clarify these rules in the rubric and interpret it again:'}</strong><ul>{current.questions.map((question, index) => <li key={index}>{question}</li>)}</ul></div>}
      {scoringIncomplete && <FormError>{es ? 'Faltan equivalencias numéricas o los puntos no coinciden con el total. Aclara la rúbrica y vuelve a interpretarla.' : 'Numeric mappings are missing or points do not match the total. Clarify the rubric and interpret it again.'}</FormError>}
      <Button disabled={disabled || !!scoringIncomplete || current.questions.length > 0 || confirmed} loading={busy} onClick={() => void confirm()}>{es ? 'Confirmar interpretación' : 'Confirm interpretation'}</Button>
    </>}
    <FormError>{error}</FormError>
  </Stack></Card>;
}
