import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2, UserPlus } from 'lucide-react';
import { messageForError } from '@/api';
import type { EnrolledStudent, ManagedClass } from '@/api/proposed';
import { classesAdmin } from '@/api/proposed';
import { gradeKey, useI18n } from '@/i18n';
import type { Column } from '@/ui';
import {

  Badge,
  Button,
  Card,
  CardHeader,
  FormError,
  Grid,
  Muted,
  QueryState,
  Row,
  Select,
  Stack,
  Table,
  TextField,
  useConfirm,
  useToast,
} from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import styles from './admin.module.css';
import type { ClassFormValue } from './ClassForm';
import { ClassForm, toClassInput } from './ClassForm';
import { DAYS } from './grades';

export function ClassDetailPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const classes = useQuery({ queryKey: ['admin', 'classes'], queryFn: () => classesAdmin.list() });

  return (
    <>
      <QueryState query={classes}>
        {(all) => {
          const c = all.find((x) => x.id === id);
          if (!c) return <Muted>{t('errors.notFoundBody')}</Muted>;
          return <ClassDetail key={c.id} cls={c} />;
        }}
      </QueryState>
    </>
  );
}

function ClassDetail({ cls }: { cls: ManagedClass }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const name = `${t(gradeKey(cls.grade))} · ${cls.group_name} · ${cls.subject}`;
  const invalidate = () => void qc.invalidateQueries({ queryKey: ['admin', 'classes'] });

  const [form, setForm] = useState<ClassFormValue>({
    grade: String(cls.grade),
    group_name: cls.group_name,
    subject: cls.subject,
    teacher_ids: cls.teachers.map((x) => x.id),
    textbook_id: cls.textbook_id ?? '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => classesAdmin.update(cls.id, toClassInput(form)),
    onSuccess: () => {
      toast.success(t('classesAdmin.saved'));
      invalidate();
    },
    onError: (err) => setFormError(messageForError(err, t('errors.generic'))),
  });

  const [schedule, setSchedule] = useState({ day: String(cls.day_of_week ?? 1), start: cls.start_time ?? '08:00', end: cls.end_time ?? '08:50' });
  const saveSchedule = useMutation({
    mutationFn: (clear: boolean) =>
      classesAdmin.schedule(cls.id, clear ? null : { day_of_week: Number(schedule.day), start_time: schedule.start, end_time: schedule.end }),
    onSuccess: () => {
      toast.success(t('classesAdmin.scheduleSaved'));
      invalidate();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  const remove = useMutation({
    mutationFn: () => classesAdmin.remove(cls.id),
    onSuccess: (r) => {
      toast.success(r.archived ? t('classesAdmin.deletedArchived') : t('classesAdmin.deleted'));
      invalidate();
      navigate('/admin/clases');
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  async function onDelete() {
    const ok = await confirm({
      title: t('classesAdmin.deleteTitle', { name }),
      message: t('classesAdmin.deleteBody'),
      confirmLabel: t('classesAdmin.delete'),
      destructive: true,
    });
    if (ok) remove.mutate();
  }

  return (
    <TeacherFrame
      surface
      back={{ to: '/admin/clases', label: t('classesAdmin.back'), current: name }}
      title={name}
      subtitle={cls.is_active ? undefined : <Badge>{t('classesAdmin.archived')}</Badge>}
      actions={
        <Button variant="danger" icon={<Trash2 size={16} />} onClick={onDelete} loading={remove.isPending}>
          {t('classesAdmin.delete')}
        </Button>
      }
    >
      <Grid min={340}>
        <Card>
          <CardHeader title={t('classesAdmin.details')} />
          <Stack gap={4}>
            <ClassForm value={form} onChange={setForm} />
            <FormError>{formError}</FormError>
            <div>
              <Button
                onClick={() => {
                  if (!form.teacher_ids.length) return setFormError(t('classesAdmin.teachersRequired'));
                  setFormError(null);
                  save.mutate();
                }}
                loading={save.isPending}
              >
                {t('classesAdmin.save')}
              </Button>
            </div>
          </Stack>
        </Card>
        <Card>
          <CardHeader title={t('classesAdmin.scheduleTitle')} />
          <Stack gap={4}>
            <div className={styles.scheduleRow}>
              <Select
                label={t('classesAdmin.day')}
                value={schedule.day}
                onChange={(e) => setSchedule((s) => ({ ...s, day: e.target.value }))}
                options={DAYS.map((d) => ({ value: String(d), label: t(`days.${d}` as 'days.1') }))}
              />
              <TextField
                label={t('classesAdmin.start')}
                type="time"
                value={schedule.start}
                onChange={(e) => setSchedule((s) => ({ ...s, start: e.target.value }))}
              />
              <TextField label={t('classesAdmin.end')} type="time" value={schedule.end} onChange={(e) => setSchedule((s) => ({ ...s, end: e.target.value }))} />
            </div>
            <Row gap={2}>
              <Button onClick={() => saveSchedule.mutate(false)} loading={saveSchedule.isPending}>
                {t('classesAdmin.saveSchedule')}
              </Button>
              {cls.day_of_week !== null && (
                <Button variant="ghost" onClick={() => saveSchedule.mutate(true)}>
                  {t('classesAdmin.clearSchedule')}
                </Button>
              )}
            </Row>
          </Stack>
        </Card>
      </Grid>
      <Students cls={cls} />
      <Muted>{t('classesAdmin.changesNote')}</Muted>
    </TeacherFrame>
  );
}

function Students({ cls }: { cls: ManagedClass }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const students = useQuery({ queryKey: ['admin', 'class-students', cls.id], queryFn: () => classesAdmin.students(cls.id) });
  const search = useQuery({
    queryKey: ['admin', 'student-search', q.trim()],
    queryFn: () => classesAdmin.searchStudents(q.trim()),
    enabled: q.trim().length >= 2,
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin', 'class-students', cls.id] });
    void qc.invalidateQueries({ queryKey: ['admin', 'classes'] });
  };
  const enroll = useMutation({
    mutationFn: (studentId: string) => classesAdmin.enroll(cls.id, [studentId]),
    onSuccess: () => {
      toast.success(t('classesAdmin.added'));
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });
  const unenroll = useMutation({
    mutationFn: (studentId: string) => classesAdmin.unenroll(cls.id, studentId),
    onSuccess: () => {
      toast.success(t('classesAdmin.removed'));
      refresh();
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  async function onRemove(s: EnrolledStudent) {
    const ok = await confirm({
      title: t('classesAdmin.removeTitle', { name: `${s.nombre} ${s.apellido}` }),
      message: t('classesAdmin.removeBody'),
      confirmLabel: t('classesAdmin.remove'),
      destructive: true,
    });
    if (ok) unenroll.mutate(s.id);
  }

  const enrolledIds = new Set(students.data?.map((s) => s.id));
  const columns: Column<EnrolledStudent>[] = [
    {
      key: 'name',
      header: t('users.colName'),
      render: (s) => (
        <span className={styles.nameCell}>
          <strong>
            {s.nombre} {s.apellido}
          </strong>
          <span className={styles.sub}>{s.email}</span>
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      render: (s) => (
        <Button variant="ghost" size="sm" onClick={() => onRemove(s)} aria-label={`${t('classesAdmin.remove')} ${s.nombre} ${s.apellido}`}>
          {t('classesAdmin.remove')}
        </Button>
      ),
    },
  ];

  return (
    <Grid min={340}>
      <Stack gap={3}>
        <h2>{t('classesAdmin.studentsTitle', { n: students.data?.length ?? cls.student_count })}</h2>
        <QueryState query={students}>
          {(rows) => (
            <Table caption={t('classesAdmin.studentsCaption')} columns={columns} rows={rows} rowKey={(s) => s.id} emptyText={t('classesAdmin.noStudents')} />
          )}
        </QueryState>
      </Stack>
      <Card>
        <CardHeader title={t('classesAdmin.addStudents')} />
        <Stack gap={3}>
          <TextField
            label={t('classesAdmin.searchStudents')}
            hint={t('classesAdmin.searchHint')}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {search.data && (
            <ul className={styles.results} aria-label={t('classesAdmin.addStudents')}>
              {search.data.map((s) => (
                <li key={s.id}>
                  <span className={styles.nameCell}>
                    <strong>
                      {s.nombre} {s.apellido}
                    </strong>
                    <span className={styles.sub}>{s.grade ? `${t(gradeKey(s.grade))} · ${s.group_name ?? ''}` : s.email}</span>
                  </span>
                  {enrolledIds.has(s.id) ? (
                    <Badge tone="success">{t('classesAdmin.enrolled')}</Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<UserPlus size={14} />}
                      onClick={() => enroll.mutate(s.id)}
                      aria-label={`${t('classesAdmin.add')} ${s.nombre} ${s.apellido}`}
                    >
                      {t('classesAdmin.add')}
                    </Button>
                  )}
                </li>
              ))}
              {search.data.length === 0 && <Muted>{t('users.empty')}</Muted>}
            </ul>
          )}
        </Stack>
      </Card>
    </Grid>
  );
}
