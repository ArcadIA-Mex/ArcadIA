import type { AssignmentQuestion } from '@/api';
import { useI18n } from '@/i18n';
import { MathText, TextArea, TextField } from '@/ui';
import styles from './work.module.css';

/** Answer control by question type: options for mcq/true-false, text otherwise. */
export function AnswerInput({
  index,
  question,
  value,
  onChange,
}: {
  index: number;
  question: AssignmentQuestion;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const label = `${t('work.yourAnswer')} (${index + 1})`;

  if ((question.type === 'mcq' || question.type === 'true_false') && question.options?.length) {
    return (
      <fieldset className={styles.options}>
        <legend className="sr-only">{label}</legend>
        {question.options.map((opt) => (
          <label key={opt} className={styles.option}>
            <input type="radio" name={`q-${index}`} value={opt} checked={value === opt} onChange={() => onChange(opt)} />
            {opt === 'Verdadero' ? t('work.trueLabel') : opt === 'Falso' ? t('work.falseLabel') : <MathText text={opt} />}
          </label>
        ))}
      </fieldset>
    );
  }
  if (question.type === 'fill_blank') {
    return <TextField label={label} placeholder={t('work.answerPh')} value={value} onChange={(e) => onChange(e.target.value)} />;
  }
  if (question.type === 'short') {
    return <TextField label={label} placeholder={t('work.answerPh')} value={value} onChange={(e) => onChange(e.target.value)} />;
  }
  return <TextArea label={label} placeholder={t('work.answerPh')} rows={4} value={value} onChange={(e) => onChange(e.target.value)} />;
}
