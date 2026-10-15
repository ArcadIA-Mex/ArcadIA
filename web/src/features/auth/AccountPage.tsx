import type { FormEvent } from 'react';
import { useState } from 'react';
import { MVP_MODE } from '@/lib/env';
import { useMutation } from '@tanstack/react-query';
import { auth as authApi, messageForError } from '@/api';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { Button, Card, CardHeader, PageHeader, TextField, useConfirm, useToast } from '@/ui';
import styles from './AccountPage.module.css';

const MIN_PASSWORD = 8;

export function AccountPage() {
  const { t } = useI18n();
  const { user, logout } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | undefined>();

  const change = useMutation({
    mutationFn: () => authApi.changePassword(current, next),
    onSuccess: () => {
      toast.success(t('auth.account.success'));
      setCurrent('');
      setNext('');
      setAgain('');
      if (MVP_MODE) logout();
    },
    onError: (err) => toast.error(messageForError(err, t('auth.account.failed'))),
  });

  if (!user) return null;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (next.length < MIN_PASSWORD) return setError(t('auth.account.tooShort'));
    if (next !== again) return setError(t('auth.account.mismatch'));
    setError(undefined);
    change.mutate();
  }

  async function onLogout() {
    if (await confirm({ title: t('nav.logout'), message: t('auth.account.logoutConfirm'), confirmLabel: t('nav.logout') })) {
      logout();
    }
  }

  return (
    <>
      <PageHeader
        title={t('auth.account.title')}
        actions={
          <Button variant="secondary" onClick={onLogout}>
            {t('nav.logout')}
          </Button>
        }
      />
      <div className={styles.grid}>
        <Card>
          <CardHeader title={`${user.nombre} ${user.apellido}`} />
          <dl className={styles.details}>
            <dt>{t('auth.account.email')}</dt>
            <dd>{user.email}</dd>
            <dt>{t('auth.account.role')}</dt>
            <dd>{t(`nav.roles.${user.role}`)}</dd>
            <dt>{t('auth.account.school')}</dt>
            <dd>{user.schoolName}</dd>
          </dl>
        </Card>
        <Card>
          <CardHeader title={t('auth.account.changePassword')} />
          <form className={styles.form} onSubmit={onSubmit} noValidate>
            <TextField
              label={t('auth.account.current')}
              type="password"
              autoComplete="current-password"
              revealLabels={{ show: t('ui.showPassword'), hide: t('ui.hidePassword') }}
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              required
            />
            <TextField
              label={t('auth.account.next')}
              type="password"
              autoComplete="new-password"
              hint={t('auth.register.passwordHint')}
              revealLabels={{ show: t('ui.showPassword'), hide: t('ui.hidePassword') }}
              value={next}
              onChange={(e) => setNext(e.target.value)}
              required
            />
            <TextField
              label={t('auth.account.confirmNext')}
              type="password"
              autoComplete="new-password"
              error={error}
              revealLabels={{ show: t('ui.showPassword'), hide: t('ui.hidePassword') }}
              value={again}
              onChange={(e) => setAgain(e.target.value)}
              required
            />
            <Button type="submit" loading={change.isPending} disabled={!current || !next || !again}>
              {t('auth.account.submit')}
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
}
