import { useMutation } from '@tanstack/react-query';
import { messageForError, teacher } from '@/api';
import { useI18n } from '@/i18n';
import { Button, FormError, Muted } from '@/ui';

const MAX_INSTRUCTIONS = 10000;

/** The backend needs real instructions (letters, at least two different words) and a 1 to 100 point scale. */
export function canGenerateRubric(instructions: string, maxScore: number) {
  const words = new Set(instructions.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  const hasInstructions = instructions.length <= MAX_INSTRUCTIONS && /\p{L}/u.test(instructions) && words.size >= 2;
  const validScale = Number.isFinite(maxScore) && maxScore >= 1 && maxScore <= 100;
  return hasInstructions && validScale;
}

/** Generation is always explicit; remounting an empty editor never restores cached text. */
export function GenerateUploadRubric({ instructions, maxScore, onDraft, disabled = false }: {
  instructions: string;
  maxScore: number;
  onDraft: (source: string) => void;
  disabled?: boolean;
}) {
  const { t, locale } = useI18n();
  const valid = canGenerateRubric(instructions, maxScore);
  const generate = useMutation({
    mutationFn: () => teacher.generateRubric(instructions, maxScore, locale),
    onSuccess: result => onDraft(result.source),
  });
  return <>
    <Button variant="secondary" disabled={disabled || !valid} loading={generate.isPending} onClick={() => generate.mutate()}>
      {t('rubricGenerate')}
    </Button>
    {!valid && <Muted>{t('rubric_generation_invalid')}</Muted>}
    {generate.error && <FormError>{messageForError(generate.error, t('rubricInterpretationFailed'))}</FormError>}
  </>;
}
