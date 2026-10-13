import { useQuery } from '@tanstack/react-query';
import { admin, messageForError } from '@/api';
import type { ClassInput } from '@/api/proposed';
import { textbooks } from '@/api/proposed';
import { gradeKey, useI18n } from '@/i18n';
import { Button, Checkbox, FormError, Muted, Select, Skeleton, TextField } from '@/ui';
import styles from './admin.module.css';
import { GRADES } from './grades';

export interface ClassFormValue {
  grade: string;
  group_name: string;
  subject: string;
  teacher_ids: string[];
  textbook_id: string;
}

export const emptyClassForm: ClassFormValue = { grade: '7', group_name: 'A', subject: '', teacher_ids: [], textbook_id: '' };

export function toClassInput(v: ClassFormValue): ClassInput {
  return {
    grade: Number(v.grade),
    group_name: v.group_name.trim().toUpperCase(),
    subject: v.subject.trim(),
    teacher_ids: v.teacher_ids,
    textbook_id: v.textbook_id || null,
  };
}

/** Grade, group, subject and teachers for a class (shared by create and edit). */
export function ClassForm({ value, onChange }: { value: ClassFormValue; onChange: (v: ClassFormValue) => void }) {
  const { t } = useI18n();
  const teachers = useQuery({ queryKey: ['admin', 'users'], queryFn: () => admin.users(), select: (all) => all.filter((u) => u.role === 'docente' && u.is_active) });
  const books = useQuery({ queryKey: ['admin', 'textbook-requests'], queryFn: () => textbooks.requests(), select: (all) => all.filter((b) => b.status === 'ready') });
  const set = (k: 'grade' | 'group_name' | 'subject' | 'textbook_id') => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });

  return (
    <div className={styles.form}>
      <Select label={t('classesAdmin.grade')} value={value.grade} onChange={set('grade')} options={GRADES.map((g) => ({ value: String(g), label: t(gradeKey(g)) }))} />
      <TextField label={t('classesAdmin.group')} hint={t('classesAdmin.groupHint')} value={value.group_name} onChange={set('group_name')} maxLength={3} />
      <TextField className={styles.full} label={t('classesAdmin.subject')} value={value.subject} onChange={set('subject')} />
      <Select
        className={styles.full}
        label={t('classesAdmin.textbook')}
        value={value.textbook_id}
        onChange={set('textbook_id')}
        options={[{ value: '', label: t('classesAdmin.textbookSep') }, ...(books.data ?? []).map((b) => ({ value: b.id, label: b.title }))]}
      />
      <fieldset className={`${styles.checks} ${styles.full}`}>
        <legend style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: 'var(--text-label)', marginBottom: 'var(--space-2)' }}>
          {t('classesAdmin.teachers')}
        </legend>
        <Muted>{t('classesAdmin.teachersHint')}</Muted>
        {teachers.isPending ? (
          <Skeleton height={60} />
        ) : teachers.isError ? (
          <FormError>
            {messageForError(teachers.error, t('errors.generic'))}{' '}
            <Button variant="ghost" size="sm" onClick={() => teachers.refetch()}>
              {t('ui.retry')}
            </Button>
          </FormError>
        ) : teachers.data.length === 0 ? (
          <Muted>{t('classesAdmin.noTeachers')}</Muted>
        ) : (
          teachers.data.map((tch) => (
            <Checkbox
              key={tch.id}
              label={`${tch.nombre} ${tch.apellido}`}
              checked={value.teacher_ids.includes(tch.id)}
              onChange={(e) =>
                onChange({
                  ...value,
                  teacher_ids: e.target.checked ? [...value.teacher_ids, tch.id] : value.teacher_ids.filter((id) => id !== tch.id),
                })
              }
            />
          ))
        )}
      </fieldset>
    </div>
  );
}
