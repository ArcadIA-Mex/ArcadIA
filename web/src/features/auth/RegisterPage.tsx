import type { FormEvent } from 'react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { KeyRound, Lock, Mail } from 'lucide-react';
import { roleHome, useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { Button, TextField } from '@/ui';
import { AuthLayout, authStyles as styles } from './AuthLayout';
import { authErrorMessage } from './authErrors';

const MIN_PASSWORD = 8;

export function RegisterPage() {
  const { t } = useI18n();
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ code: '', nombre: '', apellido: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (Object.values(form).some((v) => !v.trim())) {
      setError(t('auth.register.emptyError'));
      return;
    }
    if (form.password.length < MIN_PASSWORD) {
      setPasswordError(t('auth.register.passwordError'));
      return;
    }
    setError(null);
    setPasswordError(undefined);
    setSubmitting(true);
    try {
      const user = await register({
        code: form.code,
        email: form.email,
        password: form.password,
        nombre: form.nombre.trim(),
        apellido: form.apellido.trim(),
      });
      navigate(roleHome(user.role), { replace: true });
    } catch (err) {
      setError(authErrorMessage(err, t('auth.register.failed'), t('errors.rateLimited')));
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title={t('auth.register.title')} subtitle={t('auth.register.subtitle')}>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        {error && (
          <p className={styles.formError} role="alert">
            {error}
          </p>
        )}
        <TextField
          label={t('auth.register.code')}
          placeholder={t('auth.register.codePh')}
          icon={<KeyRound size={16} aria-hidden />}
          autoComplete="off"
          autoCapitalize="characters"
          {...field('code')}
          required
        />
        <TextField label={t('auth.register.nombre')} placeholder={t('auth.register.nombrePh')} autoComplete="given-name" {...field('nombre')} required />
        <TextField
          label={t('auth.register.apellido')}
          placeholder={t('auth.register.apellidoPh')}
          autoComplete="family-name"
          {...field('apellido')}
          required
        />
        <TextField
          label={t('auth.register.email')}
          type="email"
          placeholder={t('auth.register.emailPh')}
          icon={<Mail size={16} aria-hidden />}
          autoComplete="email"
          {...field('email')}
          required
        />
        <TextField
          label={t('auth.register.password')}
          type="password"
          placeholder="••••••••"
          icon={<Lock size={16} aria-hidden />}
          autoComplete="new-password"
          hint={t('auth.register.passwordHint')}
          error={passwordError}
          revealLabels={{ show: t('ui.showPassword'), hide: t('ui.hidePassword') }}
          minLength={MIN_PASSWORD}
          {...field('password')}
          required
        />
        <Button type="submit" block loading={submitting}>
          {submitting ? t('auth.register.submitting') : t('auth.register.submit')}
        </Button>
      </form>
      <div className={styles.divider}>{t('auth.login.or')}</div>
      <p className={styles.switch}>
        {t('auth.register.haveAccount')} <Link to="/ingresar">{t('auth.register.loginLink')}</Link>
      </p>
    </AuthLayout>
  );
}
