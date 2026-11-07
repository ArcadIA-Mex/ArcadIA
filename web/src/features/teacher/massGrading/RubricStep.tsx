import { X } from 'lucide-react';
import { GenerateUploadRubric } from '@/features/assignments/GenerateUploadRubric';
import { RubricInterpreter } from '@/features/assignments/RubricInterpreter';
import { FileDrop } from '@/features/files/FileDrop';
import { useI18n } from '@/i18n';
import { Muted, TextArea } from '@/ui';
import w from '@/features/assignments/assignmentWizard.module.css';
import styles from '../massGrading.module.css';
import type { RubricDraft } from './useRubricDraft';

/** Mass grading always scores out of 100. */
export const MASS_MAX_SCORE = 100;
const MAX_RUBRIC_BYTES = 10 * 1024 * 1024;

/** Step 3: summary of the assignment, then the rubric and its confirmed interpretation. */
export function RubricStep({ title, subject, paperCount, instructions, rubric, disabled, onError }: {
  title: string;
  subject?: string;
  paperCount: number;
  instructions: string;
  rubric: RubricDraft;
  disabled: boolean;
  onError: (message: string) => void;
}) {
  const { t } = useI18n();
  const locked = disabled || rubric.reading;
  const importFile = (file: File) => {
    onError('');
    void rubric.importFile(file, {
      readError: t('teacherUiMassGradingCouldNotReadFile'),
      failed: t('teacherUiMassGradingCouldNotReadRubric'),
    }, onError);
  };

  return <>
    <section className={w.overview}>
      <div>
        <h3>{title}</h3>
        <p>{subject}</p>
        <p>{t('teacherUiMassGradingPaperPoints', { count: paperCount })}</p>
      </div>
    </section>
    {instructions && <section className={w.reviewQuestions}>
      <h3>{t('teacherUiMassGradingInstructions')}</h3>
      <p>{instructions}</p>
    </section>}
    <div className={w.rubric}>
      <h3>{t('teacherUiMassGradingRubric')}</h3>
      <Muted>{t('teacherUiMassGradingRubricDescription')}</Muted>
      <FileDrop
        label={t('teacherUiMassGradingChooseRubric')}
        hint={t('teacherUiMassGradingRubricFileHint')}
        accept=".pdf,.docx,.txt,.png,.jpg,.jpeg"
        maxBytes={MAX_RUBRIC_BYTES}
        maxFiles={1}
        disabled={locked}
        onFiles={files => { if (files[0]) importFile(files[0]); }}
        onReject={onError}
      />
      {!rubric.source.trim() && <GenerateUploadRubric
        disabled={locked}
        instructions={instructions}
        maxScore={MASS_MAX_SCORE}
        onDraft={rubric.applyGenerated}
      />}
      {rubric.reading && <p role="status">{t('teacherUiMassGradingReadingRubric')}</p>}
      {rubric.filename && <div className={styles.uploadedRubric}>
        <Muted>{rubric.filename}</Muted>
        <button
          type="button"
          className={styles.removeRubric}
          aria-label={t('massRemoveRubric')}
          title={t('massRemoveRubric')}
          disabled={locked}
          onClick={() => { rubric.clear(); onError(''); }}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>}
      <TextArea
        label={t('teacherUiMassGradingCriteria')}
        rows={6}
        required
        maxLength={30000}
        value={rubric.source}
        onChange={event => rubric.edit(event.target.value)}
        disabled={locked}
      />
      <RubricInterpreter
        lowConfidence={rubric.uncertain}
        source={rubric.source}
        maxScore={MASS_MAX_SCORE}
        value={rubric.plan}
        onInterpret={rubric.startInterpretation}
        onConfirm={rubric.confirm}
        disabled={locked}
      />
    </div>
  </>;
}
