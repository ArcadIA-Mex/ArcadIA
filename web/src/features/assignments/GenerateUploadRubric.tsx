import { useMutation } from '@tanstack/react-query';
import { post } from '@/api/client';
import { messageForError } from '@/api';
import { useI18n } from '@/i18n';
import { Button, FormError, Muted } from '@/ui';

/** Generation is always explicit; remounting an empty editor never restores cached text. */
export function GenerateUploadRubric({ instructions, maxScore, onDraft, disabled = false }: {
  instructions: string; maxScore: number; onDraft: (source: string) => void; manual?: boolean; disabled?: boolean;
}) {
  const {t} = useI18n();
  const words = instructions.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const valid = instructions.length <= 10000 && /\p{L}/u.test(instructions) && new Set(words).size >= 2
    && Number.isFinite(maxScore) && maxScore >= 1 && maxScore <= 100;
  const generate = useMutation({
    mutationFn: () => post<{source:string}>('/api/teacher/assignments/rubric/generate', {instructions,maxScore}),
    onSuccess: result => onDraft(result.source),
  });
  return <>
    <Button variant="secondary" disabled={disabled || !valid} loading={generate.isPending} onClick={() => generate.mutate()}>{t('rubricGenerate')}</Button>
    {!valid && <Muted>{t('rubric_generation_invalid')}</Muted>}
    {generate.error && <FormError>{messageForError(generate.error,t('rubricInterpretationFailed'))}</FormError>}
  </>;
}
