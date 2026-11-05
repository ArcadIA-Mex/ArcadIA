import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { post } from '@/api/client';
import { useI18n } from '@/i18n';
import { Button, FormError, Muted } from '@/ui';

/** Mounted only while the rubric field is empty. The teacher still interprets and confirms it. */
export function GenerateUploadRubric({ instructions, maxScore, onDraft, manual = false, disabled = false }: {
  instructions: string; maxScore: number; onDraft: (source: string) => void; manual?: boolean; disabled?: boolean;
}) {
  const {locale} = useI18n();
  const es = locale === 'es';
  const [requested, setRequested] = useState(false);
  const words = instructions.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const valid = instructions.length <= 10000 && /\p{L}/u.test(instructions) && new Set(words).size >= 2;
  const hint = es ? 'Describe en las instrucciones qué deben hacer los estudiantes, o sube una rúbrica.' : 'Describe what students should do in the assignment instructions, or upload a rubric.';
  const started = !manual || requested;
  const query = useQuery({
    queryKey:['teacher','generated-upload-rubric',instructions.trim(),maxScore],
    queryFn:() => post<{source:string}>('/api/teacher/assignments/rubric/generate', {instructions,maxScore}),
    enabled:started && !disabled && valid && maxScore > 0 && maxScore <= 100,
    staleTime:Infinity, retry:false,
  });
  useEffect(() => {
    if (started && !disabled && query.data) onDraft(query.data.source);
  }, [started,disabled,query.data,onDraft]);
  if (manual && !requested) return <>
    <Button variant="secondary" disabled={disabled || !valid} onClick={() => setRequested(true)}>
      {es ? 'Generar a partir de las instrucciones' : 'Generate from instructions'}
    </Button>
    {!valid && <Muted>{hint}</Muted>}
  </>;
  if (!valid) return <Muted>{hint}</Muted>;
  if (query.error) return <FormError>{es ? 'No se pudo generar la rúbrica.' : 'Could not generate the rubric.'} <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>{es ? 'Reintentar' : 'Retry'}</Button></FormError>;
  return <Muted>{es ? 'Generando rúbrica a partir de las instrucciones…' : 'Generating a rubric from the assignment instructions…'}</Muted>;
}
