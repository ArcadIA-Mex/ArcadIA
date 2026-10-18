import { useState } from 'react';
import type { FormEvent } from 'react';
import { sendContact } from '@/api';
import type { ContactData } from '@/api';
import { useI18n } from '@/i18n';
import { contactEmail } from '@/lib/env';
import { focusFirstInvalid, validateField } from '@/lib/validation';
import { Button, FormError, TextField, TextArea, Select } from '@/ui';
import chevron from '@/assets/site/school/imgIconContainer.svg';
import { siteStyles as s } from './SiteLayout';
import styles from './school.module.css';
const states = ['Aguascalientes','Baja California','Baja California Sur','Campeche','Chiapas','Chihuahua','Ciudad de México','Coahuila','Colima','Durango','Estado de México','Guanajuato','Guerrero','Hidalgo','Jalisco','Michoacán','Morelos','Nayarit','Nuevo León','Oaxaca','Puebla','Querétaro','Quintana Roo','San Luis Potosí','Sinaloa','Sonora','Tabasco','Tamaulipas','Tlaxcala','Veracruz','Yucatán','Zacatecas'];
const emptyForm = {name:'', email:'', school:'', role:'direccion', message:'', level:'', institution:'', cct:'', state:'', website:'', phone:''};
type Field = keyof typeof emptyForm;
export function ContactForm({ school = false }: {school?: boolean}) {
  const { t } = useI18n();
  const [form, setForm] = useState(emptyForm);
  const [attempted, setAttempted] = useState(false);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [failedPayload, setFailedPayload] = useState<ContactData | null>(null);
  const required: Field[] = school ? ['school','level','institution','cct','state','email','phone'] : ['name','email','message'];
  function errorFor(key: Field) { return validateField(form[key], key === 'email' ? 'email' : key === 'website' ? 'url' : 'text', !required.includes(key)); }
  function field(key: Field) {
    const error = attempted ? errorFor(key) : undefined;
    return {name:key, value:form[key], required:required.includes(key), error:error ? t(error) : undefined, onChange: (e: {target:{value:string}}) => {setForm(f => ({...f, [key]:e.target.value})); if (status === 'failed') setStatus('idle');}};
  }
  function payload(): ContactData {
    if (!school) return {name: form.name.trim(), email: form.email.trim(), school: form.school.trim(), role:form.role, message: form.message.trim()};
    // Keep the existing contact contract; intake is not account creation.
    return {name: form.school.trim(), email:form.email.trim(), school:form.school.trim(), role:'direccion', message:[
      t('v2.schoolTitle'), ...(['level','institution','cct','state','website','phone'] as const).map(key => `${t(`v2.${key}`)}: ${form[key].trim()}`),
    ].join('\n')};
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (status === 'sending') return;
    setAttempted(true);
    if ([...required, ...(school ? ['website'] as const : [])].some(errorFor)) {focusFirstInvalid(event.currentTarget); return;}
    setStatus('sending');
    const data = payload();
    try { await sendContact(data); setStatus('sent'); }
    catch {setFailedPayload(data); setStatus('failed');}
  }
  const label = (key: Field, text: string) => text + (required.includes(key) ? ' *' : '');
  const icon = <img src={chevron} alt="" />;
  if (status === 'sent') return <p role="status" className={s.lead}>{t(school ? 'v2.sent' : 'site.contact.sent')}</p>;
  const mailto = failedPayload && contactEmail() ? `mailto:${contactEmail()}?subject=${encodeURIComponent(t('site.contact.mailSubject'))}&body=${encodeURIComponent(`${failedPayload.message}\n\n${failedPayload.name}\n${failedPayload.email}\n${failedPayload.school}`)}` : null;
  return <form noValidate onSubmit={submit} className={`${s.form} ${school ? styles.schoolForm : ''}`} aria-busy={status === 'sending'}>
    <fieldset disabled={status === 'sending'} className={school ? styles.fieldGrid : undefined}>
      {school ? <>
        <TextField label={label('school',t('v2.schoolName'))} placeholder={t('v2.schoolNamePh')} autoComplete="organization" {...field('school')} />
        <Select label={label('level',t('v2.level'))} icon={icon} options={[{value:'',label:t('v2.selectLevel')}, ...(['secondary','highSchool','both'] as const).map(key => ({value:key,label:t(`v2.${key}`)}))]} {...field('level')} />
        <Select label={label('institution',t('v2.institution'))} icon={icon} options={[{value:'',label:t('v2.selectInstitution')}, ...(['public','private'] as const).map(key => ({value:key,label:t(`v2.${key}`)}))]} {...field('institution')} />
        <TextField label={label('cct',t('v2.cct'))} placeholder={t('v2.cctPh')} autoCapitalize="characters" {...field('cct')} />
        <Select label={label('state',t('v2.state'))} icon={icon} autoComplete="address-level1" options={[{value:'',label:t('v2.selectState')}, ...states.map(value => ({value,label:value}))]} {...field('state')} />
        <TextField label={label('email',t('v2.institutionEmail'))} placeholder={t('v2.emailPh')} type="email" autoComplete="email" {...field('email')} />
        <TextField label={t('v2.website')} placeholder="https://www.tuescuela.edu.mx" type="url" autoComplete="url" {...field('website')} />
        <TextField label={label('phone',t('v2.phone'))} placeholder={t('v2.phonePh')} type="tel" autoComplete="tel" {...field('phone')} />
      </> : <>
        <TextField label={label('name',t('site.contact.name'))} autoComplete="name" {...field('name')} />
        <TextField label={label('email',t('site.contact.email'))} type="email" autoComplete="email" {...field('email')} />
        <TextField label={t('site.contact.school')} autoComplete="organization" {...field('school')} />
        <Select label={t('site.contact.role')} options={(['direccion','docente','familia','otro'] as const).map(value => ({value,label:t(`site.contact.roles.${value}`)}))} {...field('role')} />
        <TextArea label={label('message',t('site.contact.message'))} rows={5} {...field('message')} />
      </>}
    </fieldset>
    {status === 'failed' && <FormError>{t('v2.contactFailed')}{mailto && <> <a href={mailto}>{t('site.contact.mailto',{email:contactEmail()})}</a></>}</FormError>}
    {!school && <p>{t('site.contact.consent')}</p>}
    <Button type="submit" className={s.compact} loading={status === 'sending'}>{status === 'sending' ? t('ui.loading') : t(school ? 'v2.join' : 'site.contact.send')}</Button>
  </form>;
}
