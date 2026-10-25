import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { auth as authApi } from '@/api';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { Button, Card, CardHeader, FormError, TextField } from '@/ui';
import { SiteLayout, LanguageSelect, siteStyles as s } from '../site/SiteLayout';
import styles from './auth.module.css';
export function AccountPage() {
  const {user,logout} = useAuth();
  const {t} = useI18n();
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const [form,setForm] = useState({current:'',next:'',again:''});
  const [status,setStatus] = useState<'idle'|'sending'|'failed'|'short'|'mismatch'>('idle');
  if (!user) return null;
  async function submit(event:FormEvent) {
    event.preventDefault(); if (status === 'sending') return;
    if (form.next.length < 8) {setStatus('short'); return;}
    if (form.next !== form.again) {setStatus('mismatch'); return;}
    setStatus('sending');
    try {await authApi.changePassword(form.current,form.next); logout(); navigate('/ingresar',{replace:true,state:{passwordChanged:true}});}
    catch {setStatus('failed');}
  }
  const revealLabels = {show:t('ui.showPassword'),hide:t('ui.hidePassword')};
  return <SiteLayout><div className={s.content}><h1>{t('v2.settings')}</h1>
    <Card><CardHeader title={`${user.nombre} ${user.apellido}`} /><p>{user.email}</p><p>{t(`nav.roles.${user.role}`)} · {user.schoolName}</p></Card>
    <Card><LanguageSelect full /><p>{t('v2.languageHelp')}</p></Card>
    <Card><CardHeader title={t('auth.account.changePassword')} /><form className={s.form} onSubmit={submit}>
      <fieldset disabled={status === 'sending'}>{(['current','next','again'] as const).map(key => <TextField key={key} label={t(`auth.account.${key === 'again' ? 'confirmNext' : key}`)} type="password" autoComplete={key === 'current' ? 'current-password' : 'new-password'} revealLabels={revealLabels} required value={form[key]} onChange={e => {setForm(f => ({...f,[key]:e.target.value}));setStatus('idle');}} />)}</fieldset>
      {['short','mismatch','failed'].includes(status) && <FormError>{t(status === 'short' ? 'auth.account.tooShort' : status === 'mismatch' ? 'auth.account.mismatch' : 'auth.account.failed')}</FormError>}
      <Button className={s.pill} type="submit" loading={status === 'sending'} disabled={!form.current || !form.next || !form.again}>{t('auth.account.submit')}</Button>
    </form></Card>
    <div><Button variant="secondary" className={`${s.pill} ${s.outline}`} onClick={() => dialog.current?.showModal()}>{t('nav.logout')}</Button></div>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="logout-title"><h2 id="logout-title">{t('nav.logout')}</h2><p>{t('auth.account.logoutConfirm')}</p><div className={s.headerActions}><Button variant="secondary" onClick={() => dialog.current?.close()}>{t('ui.cancel')}</Button><Button onClick={logout}>{t('nav.logout')}</Button></div></dialog>
  </div></SiteLayout>;
}
