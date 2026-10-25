import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { admin, messageForError } from '@/api';
import type { AdminClass } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import { GRADES, DAYS } from '@/features/admin/grades';
import { Button, Card, EmptyState, FormError, Muted, QueryState, Select, Stack, TextField, useToast } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';

export function ClassesPage() {
  const { t } = useI18n();
  const classes = useQuery({ queryKey: ['admin', 'classes'], queryFn: () => admin.classes() });
  return <TeacherFrame surface title={t('classesAdmin.title')} subtitle={t('mvp.classScope')}>
    <CreateClass />
    <QueryState query={classes}>{rows => rows.length ? <ul>{rows.map(c => <li key={c.id}><Link to={`/admin/clases/${c.id}`}>{t(gradeKey(c.grade))} · {c.group_name} · {c.subject}</Link> — {c.teacher_nombre} {c.teacher_apellido}</li>)}</ul> : <EmptyState title={t('home.teacher.noClasses')} />}</QueryState>
  </TeacherFrame>;
}

function CreateClass() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const teachers = useQuery({ queryKey: ['admin', 'users'], queryFn: () => admin.users() });
  const [form, setForm] = useState({ teacher_id: '', grade: '7', group_name: 'A', subject: '' });
  const create = useMutation({
    mutationFn: () => admin.createClass({ ...form, grade: Number(form.grade), group_name: form.group_name.trim().toUpperCase(), subject: form.subject.trim() }),
    onSuccess: () => { toast.success(t('classesAdmin.created')); void qc.invalidateQueries({ queryKey: ['admin', 'classes'] }); },
  });
  return <Card><Stack gap={3}>
    <QueryState query={teachers}>{users => <Select label={t('mvp.teacher')} value={form.teacher_id} onChange={e => setForm({ ...form, teacher_id: e.target.value })} options={[{ value: '', label: t('mvp.chooseTeacher') }, ...users.filter(u => u.role === 'docente' && u.is_active).map(u => ({ value: u.id, label: `${u.nombre} ${u.apellido}` }))]} />}</QueryState>
    <Select label={t('classesAdmin.grade')} value={form.grade} onChange={e => setForm({ ...form, grade: e.target.value })} options={GRADES.map(g => ({ value: String(g), label: t(gradeKey(g)) }))} />
    <TextField label={t('classesAdmin.group')} maxLength={3} value={form.group_name} onChange={e => setForm({ ...form, group_name: e.target.value })} />
    <TextField label={t('classesAdmin.subject')} value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} />
    <Muted>{t('mvp.classScope')}</Muted>
    <FormError>{create.isError ? messageForError(create.error, t('errors.generic')) : null}</FormError>
    <div><Button disabled={!form.teacher_id || !form.subject.trim() || !/^[A-Z0-9]{1,3}$/.test(form.group_name.trim().toUpperCase())} loading={create.isPending} onClick={() => create.mutate()}>{t('classesAdmin.create')}</Button></div>
  </Stack></Card>;
}

export function ClassDetailPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const classes = useQuery({ queryKey: ['admin', 'classes'], queryFn: () => admin.classes() });
  return <QueryState query={classes}>{rows => {
    const cls = rows.find(c => c.id === id);
    return cls ? <ClassDetail key={cls.id} cls={cls} /> : <EmptyState title={t('errors.notFoundBody')} />;
  }}</QueryState>;
}

function ClassDetail({ cls }: { cls: AdminClass }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [day, setDay] = useState(String(cls.day_of_week ?? 1));
  const [start, setStart] = useState(cls.start_time ?? '08:00');
  const [end, setEnd] = useState(cls.end_time ?? '08:50');
  const save = useMutation({
    mutationFn: () => admin.setClassSchedule(cls.id, { day_of_week: Number(day), start_time: start, end_time: end }),
    onSuccess: () => { toast.success(t('classesAdmin.scheduleSaved')); void qc.invalidateQueries({ queryKey: ['admin', 'classes'] }); },
  });
  const name = `${t(gradeKey(cls.grade))} · ${cls.group_name} · ${cls.subject}`;
  return <TeacherFrame surface title={name} subtitle={`${cls.teacher_nombre} ${cls.teacher_apellido}`} back={{ to: '/admin/clases', label: t('classesAdmin.back'), current: name }}><Stack gap={3}>
    <Muted>{t('mvp.classScope')}</Muted>
    <Select label={t('classesAdmin.day')} value={day} onChange={e => setDay(e.target.value)} options={DAYS.map(d => ({ value: String(d), label: t(`days.${d}` as 'days.1') }))} />
    <TextField type="time" label={t('classesAdmin.start')} value={start} onChange={e => setStart(e.target.value)} />
    <TextField type="time" label={t('classesAdmin.end')} value={end} onChange={e => setEnd(e.target.value)} />
    <FormError>{save.isError ? messageForError(save.error, t('errors.generic')) : null}</FormError>
    <div><Button disabled={!start || !end || start >= end} loading={save.isPending} onClick={() => save.mutate()}>{t('mvp.schedule')}</Button></div>
  </Stack></TeacherFrame>;
}
