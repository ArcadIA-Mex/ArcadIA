import type { FormEvent } from 'react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Lock, Mail } from 'lucide-react';
import { safeNext, useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { Button, Dialog, TextField } from '@/ui';
import { AuthLayout, authStyles as styles } from './AuthLayout';
import { authErrorMessage } from './authErrors';
import { DemoAccounts } from './DemoAccounts';

export function LoginPage() {
  const { t } = useI18n();
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError(t('auth.login.emptyError'));
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(email, password);
      navigate(safeNext(params.get('next'), user.role), { replace: true });
    } catch (err) {
      setError(authErrorMessage(err, t('auth.login.failed'), t('errors.rateLimited')));
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title={t('auth.login.title')} subtitle={t('auth.login.subtitle')}>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        {error && (
          <p className={styles.formError} role="alert">
            {error}
          </p>
        )}
        <TextField
          label={t('auth.login.email')}
          type="email"
          autoComplete="email"
          placeholder={t('auth.login.emailPh')}
          icon={<Mail size={16} aria-hidden />}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          data-testid="login-email"
          required
        />
        <TextField
          label={t('auth.login.password')}
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          icon={<Lock size={16} aria-hidden />}
          revealLabels={{ show: t('ui.showPassword'), hide: t('ui.hidePassword') }}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          data-testid="login-password"
          required
        />
        <button type="button" className={styles.forgot} onClick={() => setForgotOpen(true)}>
          {t('auth.login.forgot')}
        </button>
        <Button type="submit" block loading={submitting} data-testid="login-submit">
          {submitting ? t('auth.login.submitting') : t('auth.login.submit')}
        </Button>
      </form>
      <DemoAccounts
        onPick={(demoEmail, demoPassword) => {
          setEmail(demoEmail);
          setPassword(demoPassword);
        }}
      />
      <div className={styles.divider}>{t('auth.login.or')}</div>
      <p className={styles.switch}>
        {t('auth.login.noAccount')} <Link to="/registro">{t('auth.login.signupLink')}</Link>
      </p>
      <Dialog
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title={t('auth.login.forgotTitle')}
        actions={<Button onClick={() => setForgotOpen(false)}>{t('ui.close')}</Button>}
      >
        <p>{t('auth.login.forgotBody')}</p>
      </Dialog>
    </AuthLayout>
  );
}
