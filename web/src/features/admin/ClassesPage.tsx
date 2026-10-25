import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { messageForError } from '@/api';
import type { ManagedClass } from '@/api/proposed';
import { classesAdmin } from '@/api/proposed';
import { gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import { Badge, Button, Dialog, FormError, Muted, QueryState, Stack, Table, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import styles from './admin.module.css';
import type { ClassFormValue } from './ClassForm';
import { ClassForm, emptyClassForm, toClassInput } from './ClassForm';

export function useScheduleLabel() {
  const { t } = useI18n();
  return (c: Pick<ManagedClass, 'day_of_week' | 'start_time' | 'end_time'>) =>
    c.day_of_week !== null && c.start_time && c.end_time
      ? t('classesAdmin.schedule', { day: t(`days.${c.day_of_week}` as 'days.1'), start: c.start_time, end: c.end_time })
      : t('classesAdmin.noSchedule');
}

export function ClassesPage() {
  const { t } = useI18n();
  const [creating, setCreating] = useState(false);
  const classes = useQuery({ queryKey: ['admin', 'classes'], queryFn: () => classesAdmin.list() });
  const scheduleLabel = useScheduleLabel();

  const columns: Column<ManagedClass>[] = [
    {
      key: 'class',
      header: t('classesAdmin.colClass'),
      render: (c) => (
        <span className={styles.nameCell}>
          <Link to={`/admin/clases/${c.id}`} className={styles.linkButton}>
            {t(gradeKey(c.grade))} · {c.group_name}
          </Link>
          <span className={styles.sub}>{c.subject}</span>
        </span>
      ),
    },
    { key: 'teachers', header: t('classesAdmin.colTeachers'), render: (c) => c.teachers.map((x) => `${x.nombre} ${x.apellido}`).join(', ') || '—' },
    { key: 'students', header: t('classesAdmin.colStudents'), numeric: true, render: (c) => c.student_count },
    { key: 'schedule', header: t('classesAdmin.colSchedule'), render: scheduleLabel },
    {
      key: 'status',
      header: t('classesAdmin.colStatus'),
      render: (c) => <Badge tone={c.is_active ? 'success' : 'neutral'}>{c.is_active ? t('classesAdmin.active') : t('classesAdmin.archived')}</Badge>,
    },
  ];

  return (
    <TeacherFrame
      surface
      title={t('classesAdmin.title')}
      subtitle={t('classesAdmin.subtitle')}
      actions={
        <Button icon={<Plus size={16} />} onClick={() => setCreating(true)}>
          {t('classesAdmin.create')}
        </Button>
      }
    >
      <QueryState query={classes}>
        {(rows) => (
          <Stack gap={3}>
            <Table
              caption={t('classesAdmin.caption')}
              columns={columns}
              rows={[...rows].sort((a, b) => b.is_active - a.is_active || a.grade - b.grade)}
              rowKey={(c) => c.id}
              emptyText={t('users.empty')}
            />
            <Muted>{t('classesAdmin.changesNote')}</Muted>
          </Stack>
        )}
      </QueryState>
      {creating && <CreateClassDialog onClose={() => setCreating(false)} />}
    </TeacherFrame>
  );
}

function CreateClassDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState<ClassFormValue>(emptyClassForm);
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () => classesAdmin.create(toClassInput(form)),
    onSuccess: () => {
      toast.success(t('classesAdmin.created'));
      void qc.invalidateQueries({ queryKey: ['admin', 'classes'] });
      onClose();
    },
    onError: (err) => setError(messageForError(err, t('errors.generic'))),
  });

  function onSubmit() {
    if (!form.subject.trim()) return setError(t('users.required'));
    if (!form.teacher_ids.length) return setError(t('classesAdmin.teachersRequired'));
    setError(null);
    create.mutate();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('classesAdmin.createTitle')}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button onClick={onSubmit} loading={create.isPending}>
            {t('classesAdmin.create')}
          </Button>
        </>
      }
    >
      <ClassForm value={form} onChange={setForm} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
