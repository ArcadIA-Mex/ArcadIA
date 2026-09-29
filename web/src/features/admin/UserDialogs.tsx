import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { admin, messageForError } from '@/api';
import { gradeKey, useI18n } from '@/i18n';
import { Button, Dialog, FormError, Select, TextField, useToast } from '@/ui';
import styles from './admin.module.css';
import { GRADES } from './grades';

/** Creates one teacher or student account with a password. */
export function CreateUserDialog({ defaultRole, onClose }: { defaultRole: 'docente' | 'estudiante'; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({ role: defaultRole, nombre: '', apellido: '', email: '', password: '', grade: '7', group: 'A' });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const create = useMutation({
    mutationFn: () =>
      admin.createUser({
        role: form.role,
        nombre: form.nombre.trim(),
        apellido: form.apellido.trim(),
        email: form.email.trim(),
        password: form.password,
        ...(form.role === 'estudiante' ? { grade: Number(form.grade), group_name: form.group.trim().toUpperCase() } : {}),
      }),
    onSuccess: () => {
      toast.success(t('users.created'));
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      onClose();
    },
    onError: (err) => setError(messageForError(err, t('errors.generic'))),
  });

  function onSubmit() {
    if (!form.nombre.trim() || !form.apellido.trim() || !form.email.trim()) return setError(t('users.required'));
    if (form.password.length < 8) return setError(t('auth.register.passwordError'));
    setError(null);
    create.mutate();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('users.createTitle')}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button onClick={onSubmit} loading={create.isPending}>
            {t('users.create')}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <Select
          className={styles.full}
          label={t('users.role')}
          value={form.role}
          onChange={set('role')}
          options={[
            { value: 'docente', label: t('users.roleDocente') },
            { value: 'estudiante', label: t('users.roleEstudiante') },
          ]}
        />
        <TextField label={t('users.nombre')} value={form.nombre} onChange={set('nombre')} autoComplete="off" />
        <TextField label={t('users.apellido')} value={form.apellido} onChange={set('apellido')} autoComplete="off" />
        <TextField className={styles.full} label={t('users.email')} type="email" value={form.email} onChange={set('email')} autoComplete="off" />
        <TextField className={styles.full} label={t('users.password')} type="password" hint={t('users.passwordHint')} value={form.password} onChange={set('password')} autoComplete="new-password" />
        {form.role === 'estudiante' && (
          <>
            <Select label={t('users.grade')} value={form.grade} onChange={set('grade')} options={GRADES.map((g) => ({ value: String(g), label: t(gradeKey(g)) }))} />
            <TextField label={t('users.group')} value={form.group} onChange={set('group')} maxLength={3} />
          </>
        )}
      </div>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
