import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ClassRow } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import { EmptyState, QueryState, Select } from '@/ui';

/** "All my classes" or one class; value is the class id or ''. */
export function ClassFilter({ classes, value, onChange, label, allLabel }: { classes: ClassRow[]; value: string; onChange: (v: string) => void; label: string; allLabel?: string }) {
  const { t } = useI18n();
  return (
    <Select
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={[
        ...(allLabel ? [{ value: '', label: allLabel }] : []),
        ...classes.map((c) => ({ value: c.id, label: t('assign.classOption', { grade: t(gradeKey(c.grade)), group: c.group_name, subject: c.subject }) })),
      ]}
    />
  );
}

/**
 * Loading, error and "no classes yet" states for the teacher's class list. Pages whose
 * other queries wait on the classes would otherwise sit on a skeleton forever.
 */
export function WithClasses({ query, children }: { query: UseQueryResult<ClassRow[]>; children: (classes: ClassRow[]) => ReactNode }) {
  const { t } = useI18n();
  return (
    <QueryState query={query}>
      {(classes) => (classes.length === 0 ? <EmptyState title={t('home.teacher.noClasses')} text={t('home.teacher.noClassesText')} /> : children(classes))}
    </QueryState>
  );
}
