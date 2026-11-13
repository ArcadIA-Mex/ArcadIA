import type { UseQueryResult } from '@tanstack/react-query';
import type { TeacherClass } from '@/api/teacher';
import { classLabel } from '@shared/classes/classLabel';
import { useI18n } from '@/i18n';
import { QueryState, Select, TextArea, TextField } from '@/ui';
import w from '@/features/assignments/assignmentWizard.module.css';

export type SetupFields = { title: string; classId: string; instructions: string };

/** Step 1: title, class and optional instructions. */
export function SetupStep({ fields, onChange, classes, disabled }: {
  fields: SetupFields;
  onChange: (change: Partial<SetupFields>) => void;
  classes: UseQueryResult<TeacherClass[]>;
  disabled: boolean;
}) {
  const { t, locale } = useI18n();
  return <div className={w.editor}>
    <TextField
      label={t('teacherUiMassGradingAssignmentTitle')}
      maxLength={200}
      required
      value={fields.title}
      onChange={event => onChange({ title: event.target.value })}
      disabled={disabled}
    />
    <QueryState query={classes}>{rows => <Select
      label={t('teacherUiClass')}
      value={fields.classId}
      onChange={event => onChange({ classId: event.target.value })}
      options={[
        { value: '', label: t('teacherUiMassGradingChooseClass') },
        ...rows.map(row => ({ value: row.id, label: classLabel(row, locale) })),
      ]}
      disabled={disabled}
    />}</QueryState>
    <TextArea
      label={t('teacherUiMassGradingInstructionsOptional')}
      placeholder={t('massInstructionsPlaceholder')}
      maxLength={10000}
      value={fields.instructions}
      onChange={event => onChange({ instructions: event.target.value })}
      disabled={disabled}
    />
  </div>;
}
