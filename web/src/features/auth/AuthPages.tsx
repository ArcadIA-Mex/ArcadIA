import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { ApiError, NetworkError } from '@/api';
import { useAuth, safeNext, roleHome } from '@/auth';
import { useI18n } from '@/i18n';
import { Button, TextField, Logo, FormError } from '@/ui';
import { DemoAccounts } from './DemoAccounts';
import { focusFirstInvalid, validateField } from '@/lib/validation';
import { SiteLayout, siteStyles } from '../site/SiteLayout';
import { API_URL } from '@/lib/env';
import circle from '@/assets/site/login/imgEllipse22.svg';
import mail from '@/assets/site/login/imgMail.svg';
import lock from '@/assets/site/login/imgLock.svg';
import eye from '@/assets/site/login/imgEye.svg';
import line from '@/assets/site/login/imgLine.svg';
import styles from './auth.module.css';

export function AuthPage({ register = false }: { register?: boolean }) {
  const { t } = useI18n();
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState({ code: '', nombre: '', apellido: '', email: '', password: '' });
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  /** Why Google sign-in couldn't start, as a message key; null when it didn't fail. */
  const [googleFailure, setGoogleFailure] = useState<null | 'auth.login.googleUnavailable' | 'errors.rateLimited'>(null);
  const fields = register ? ['code', 'nombre', 'apellido', 'email', 'password'] as const : ['email', 'password'] as const;
  function errorFor(key: typeof fields[number]) { return validateField(form[key], key === 'email' ? 'email' : key === 'password' && register ? 'password' : 'text'); }
  function field(key: typeof fields[number]) {
    const error = attempted ? errorFor(key) : undefined;
    return { name: key, value: form[key], onChange: (e: {target:{value:string}}) => {setForm(prev => ({...prev, [key]: e.target.value})); setFailure(null); setGoogleFailure(null);}, error: error ? t(error) : undefined, required: true };
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setAttempted(true);
    if (fields.some(errorFor)) { focusFirstInvalid(event.currentTarget); return; }
    setBusy(true); setFailure(null); setGoogleFailure(null);
    try {
      const user = register ? await auth.register({...form, nombre: form.nombre.trim(), apellido: form.apellido.trim()}) : await auth.login(form.email, form.password);
      navigate(register ? roleHome(user.role) : safeNext(params.get('next'), user.role), {replace: true});
    } catch (error) { setFailure(error); }
    finally { setBusy(false); }
  }
  async function beginGoogleLogin() {
    if (googleBusy) return;
    setGoogleBusy(true); setFailure(null); setGoogleFailure(null);
    const transaction = globalThis.crypto.randomUUID();
    window.sessionStorage.setItem('arcadia.google.transaction', transaction);
    const next = params.get('next');
    const returnTo = `${window.location.origin}/ingresar/google?tx=${encodeURIComponent(transaction)}${next ? `&next=${encodeURIComponent(next)}` : ''}`;
    let reason: 'auth.login.googleUnavailable' | 'errors.rateLimited' = 'auth.login.googleUnavailable';
    try {
      const response = await fetch(`${API_URL}/api/auth/google/start?response=json&returnTo=${encodeURIComponent(returnTo)}`, { credentials: 'include', headers: { Accept: 'application/json' } });
      const body = await response.json().catch(() => null) as { url?: string } | null;
      if (response.status === 429) reason = 'errors.rateLimited';
      if (!response.ok || !body?.url) throw new Error('google-unavailable');
      window.location.assign(body.url);
    } catch {
      window.sessionStorage.removeItem('arcadia.google.transaction');
      setGoogleFailure(reason);
    } finally {
      setGoogleBusy(false);
    }
  }
  const failureText = googleFailure ? t(googleFailure) : failure instanceof ApiError && failure.status === 429 ? t('errors.rateLimited') : failure instanceof NetworkError ? t(failure.kind === 'timeout' ? 'transport.timeout' : 'transport.offline') : t(register ? 'auth.register.failed' : 'auth.login.failed');
  const revealLabels = {show:t('ui.showPassword'), hide:t('ui.hidePassword')};
  return <SiteLayout footer={false}><div className={`${styles.scene} ${register ? styles.register : ''}`}>
    <div className={styles.backdrop} /><img className={styles.circle} src={circle} alt="" />
    <section className={styles.card} aria-labelledby="auth-title"><Link to="/" aria-label={`ArcadIA · ${t('v2.home')}`}><Logo large /></Link>
      <div className={styles.heading}><h1 id="auth-title" className={register ? 'sr-only' : undefined}>{t(register ? 'auth.register.title' : 'auth.login.title')}</h1><p>{t(register ? 'v2.registerSubtitle' : 'v2.loginSubtitle')}</p></div>
      <form noValidate className={`${siteStyles.form} ${styles.form}`} onSubmit={submit} aria-busy={busy}>
        {!register && location.state?.passwordChanged && <p role="status">{t('auth.account.success')}</p>}
        <fieldset disabled={busy}>
          {register && <><TextField label={t('auth.register.code')} placeholder={t('auth.register.codePh')} autoCapitalize="characters" autoComplete="off" {...field('code')} />
            <TextField label={t('auth.register.nombre')} placeholder={t('auth.register.nombrePh')} autoComplete="given-name" {...field('nombre')} />
            <TextField label={t('auth.register.apellido')} placeholder={t('auth.register.apellidoPh')} autoComplete="family-name" {...field('apellido')} />
          </>}
          <TextField className={register ? styles.registerEmail : undefined} label={t('auth.login.email')} type="email" placeholder={t('auth.login.emailPh')} icon={<img src={mail} alt="" />} autoComplete="email" data-testid={register ? undefined : 'login-email'} {...field('email')} />
          <div><TextField label={t('auth.login.password')} type="password" placeholder="••••••••" icon={<img src={lock} alt="" />} revealIcon={<img src={eye} alt="" />} revealLabels={revealLabels} autoComplete={register ? 'new-password' : 'current-password'} data-testid={register ? undefined : 'login-password'} hint={register ? t('auth.register.passwordHint') : undefined} {...field('password')} />
            {!register && <button type="button" className={styles.forgot} onClick={() => dialog.current?.showModal()}>{t('auth.login.forgot')}</button>}
          </div>
        </fieldset>
        {(failure != null || googleFailure) && <FormError>{failureText}</FormError>}
        <Button type="submit" className={siteStyles.pill} block loading={busy} data-testid={register ? undefined : 'login-submit'}>{busy ? t(register ? 'auth.register.submitting' : 'auth.login.submitting') : t(register ? 'auth.register.submit' : 'v2.enter')}</Button>
      </form>
      {!register && <DemoAccounts onPick={(email, password) => { setForm(prev => ({...prev, email, password})); setFailure(null); }} />}
      <div className={styles.switchGroup}><div className={styles.divider}><span><img src={line} alt="" /></span>{t('auth.login.or')}<span><img src={line} alt="" /></span></div>
        {!register && <button type="button" className={styles.googleButton} onClick={() => void beginGoogleLogin()} disabled={googleBusy} aria-busy={googleBusy}>
          {googleBusy ? t('auth.login.googleLoading') : t('auth.login.google')}
        </button>}
        <p>{t(register ? 'auth.register.haveAccount' : 'auth.login.noAccount')} <Link to={`${register ? '/ingresar' : '/registro'}${params.get('next') ? `?next=${encodeURIComponent(params.get('next')!)}` : ''}`}>{t(register ? 'auth.register.loginLink' : 'v2.freeRegister')}</Link></p>
      </div>
    </section>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="forgot-title" onClick={e => {if (e.target === e.currentTarget) dialog.current?.close();}}><h2 id="forgot-title">{t('auth.login.forgotTitle')}</h2><p>{t('auth.login.forgotBody')}</p><Button className={siteStyles.pill} onClick={() => dialog.current?.close()}>{t('ui.close')}</Button></dialog>
  </div></SiteLayout>;
}

export function GoogleCallbackPage() {
  const { completeSession } = useAuth();
  const navigate = useNavigate();
  const { t } = useI18n();
  const [error, setError] = useState(false);
  const requiresPassword = new URLSearchParams(window.location.search).get('oauth_error') === 'oauth_link_requires_password';
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const token = hash.get('token');
    const query = new URLSearchParams(window.location.search);
    const failure = query.get('oauth_error');
    const transaction = query.get('tx');
    const expected = window.sessionStorage.getItem('arcadia.google.transaction');
    window.sessionStorage.removeItem('arcadia.google.transaction');
    // The callback reads and clears one-time values from the URL and session storage, so it runs once in an effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!token || failure || !transaction || !expected || transaction !== expected) { setError(true); return; }
    void completeSession(token).then(user => navigate(safeNext(new URLSearchParams(window.location.search).get('next'), user.role), { replace: true })).catch(() => setError(true));
  }, [completeSession, navigate]);
  return <SiteLayout footer={false}><div className={siteStyles.content} role={error ? 'alert' : 'status'}>
    <h1>{error ? t(requiresPassword ? 'auth.login.googleRequiresPassword' : 'auth.login.googleFailed') : t('auth.login.googleLoading')}</h1>
    {error && <Link to="/ingresar">{t('v2.backHome')}</Link>}
  </div></SiteLayout>;
}
