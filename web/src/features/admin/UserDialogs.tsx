import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AdminUser } from '@/api';
import { admin, messageForError } from '@/api';
import { consent } from '@/api/proposed';
import { gradeKey, useI18n } from '@/i18n';
import { Button, Dialog, FormError, Muted, Select, Stack, TextField, useToast } from '@/ui';
import styles from './admin.module.css';
import { GRADES } from './grades';

const fullName = (u: AdminUser) => `${u.nombre} ${u.apellido}`;

/** Readable temporary password: no 0/O or 1/l/I, so it can be dictated or written down. */
function generatePassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const values = new Uint32Array(10);
  crypto.getRandomValues(values);
  return Array.from(values, (v) => chars[v % chars.length]).join('');
}

/** Admin sets a new password for a user who forgot theirs (uses PATCH /api/admin/users/:id). */
export function ResetPasswordDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const name = fullName(user);

  const reset = useMutation({
    mutationFn: () => admin.updateUser(user.id, { password }),
    onSuccess: () => {
      toast.success(t('resetPassword.done', { name: user.nombre }));
      onClose();
    },
    onError: (err) => setError(messageForError(err, t('errors.generic'))),
  });

  function onSubmit() {
    if (password.length < 8) return setError(t('resetPassword.tooShort'));
    if (password !== confirm) return setError(t('resetPassword.mismatch'));
    setError(null);
    reset.mutate();
  }

  function onGenerate() {
    const p = generatePassword();
    setPassword(p);
    setConfirm(p);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('resetPassword.title', { name })}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button variant="danger" onClick={onSubmit} loading={reset.isPending}>
            {t('resetPassword.submit')}
          </Button>
        </>
      }
    >
      <Stack gap={4}>
        <p>{t('resetPassword.body')}</p>
        <TextField
          label={t('resetPassword.next')}
          type="password"
          autoComplete="new-password"
          hint={t('auth.register.passwordHint')}
          revealLabels={{ show: t('ui.showPassword'), hide: t('ui.hidePassword') }}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <TextField label={t('resetPassword.confirm')} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <div>
          <Button variant="secondary" size="sm" onClick={onGenerate}>
            {t('resetPassword.generate')}
          </Button>
        </div>
        <FormError>{error}</FormError>
      </Stack>
    </Dialog>
  );
}

/** Records that the school received the signed parental consent form. */
export function ConsentDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [guardian, setGuardian] = useState('');
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => consent.set(user.id, { status: 'granted', guardian_name: guardian.trim() }),
    onSuccess: () => {
      toast.success(t('consent.granted'));
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      onClose();
    },
    onError: (err) => setError(messageForError(err, t('errors.generic'))),
  });

  function onSubmit() {
    if (!guardian.trim()) return setError(t('consent.guardianRequired'));
    setError(null);
    save.mutate();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('consent.grantTitle', { name: fullName(user) })}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('ui.cancel')}
          </Button>
          <Button onClick={onSubmit} loading={save.isPending}>
            {t('consent.grant')}
          </Button>
        </>
      }
    >
      <Stack gap={4}>
        <Muted>{t('consent.grantBody')}</Muted>
        <TextField label={t('consent.guardian')} autoComplete="off" value={guardian} onChange={(e) => setGuardian(e.target.value)} />
        <FormError>{error}</FormError>
      </Stack>
    </Dialog>
  );
}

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
