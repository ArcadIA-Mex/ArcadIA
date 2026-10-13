import type { FormEvent } from 'react';
import { useState } from 'react';
import { Check } from 'lucide-react';
import mascotPrepa from '@/assets/brand/mascot-preparatoria.png';
import mascotSecundaria from '@/assets/brand/mascot-secundaria.png';
import { messageForError } from '@/api';
import { publicSite } from '@/api/proposed';
import { formatDate, useI18n } from '@/i18n';
import { contactEmail } from '@/lib/env';
import { Button, Card, CardHeader, FormError, Muted, Select, TextArea, TextField } from '@/ui';
import styles from './site.module.css';
import { SiteLayout } from './SiteLayout';

export function LevelPage({ level }: { level: 'secundaria' | 'preparatoria' }) {
  const { t } = useI18n();
  return (
    <SiteLayout>
      <div className={styles.content}>
        <img className={styles.mascot} src={level === 'secundaria' ? mascotSecundaria : mascotPrepa} alt="" style={{ alignSelf: 'center' }} />
        <h1 className={styles.displayTitle}>{t(`site.level.${level}Title`)}</h1>
        <p className={styles.lead}>{t(`site.level.${level}Body`)}</p>
        <ul className={styles.checkList}>
          {(['point1', 'point2', 'point3'] as const).map((p) => (
            <li key={p}>
              <Check size={18} color="var(--color-primary-strong)" aria-hidden /> {t(`site.level.${p}`)}
            </li>
          ))}
        </ul>
        <div className={styles.headerActions}>
          <a href="/ingresar" className={`${styles.pill} ${styles.pillOutline}`} style={{ display: 'inline-flex' }}>
            {t('site.level.login')}
          </a>
          <a href="/registro" className={`${styles.pill} ${styles.pillSolid}`}>
            {t('site.level.register')}
          </a>
        </div>
      </div>
    </SiteLayout>
  );
}

export function PricingPage() {
  const { t } = useI18n();
  const plans = [
    { key: 'pilot', body: 'pilotBody' },
    { key: 'school', body: 'schoolBody' },
    { key: 'network', body: 'networkBody' },
  ] as const;
  return (
    <SiteLayout>
      <div className={styles.content}>
        <h1 className={styles.displayTitle}>{t('site.pricing.title')}</h1>
        <p className={styles.lead}>{t('site.pricing.subtitle')}</p>
        <div className={styles.plans}>
          {plans.map((p) => (
            <Card key={p.key}>
              <CardHeader title={t(`site.pricing.${p.key}`)} />
              <p>{t(`site.pricing.${p.body}`)}</p>
            </Card>
          ))}
        </div>
        <Card>
          <CardHeader title={t('site.pricing.includes')} />
          <ul className={styles.checkList}>
            {(['feature1', 'feature2', 'feature3'] as const).map((f) => (
              <li key={f}>
                <Check size={18} color="var(--color-primary-strong)" aria-hidden /> {t(`site.pricing.${f}`)}
              </li>
            ))}
          </ul>
        </Card>
        <a href="/contacto" className={`${styles.pill} ${styles.pillSolid}`} style={{ alignSelf: 'flex-start' }}>
          {t('site.pricing.cta')}
        </a>
        <p className={styles.draft}>{t('site.pricing.note')}</p>
      </div>
    </SiteLayout>
  );
}

export function ContactPage() {
  const { t } = useI18n();
  const [form, setForm] = useState({ name: '', email: '', school: '', role: 'direccion', message: '' });
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [mailto, setMailto] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  /** The contact endpoint is still a proposal: if it fails, offer the same message by email. */
  function mailtoLink() {
    const body = [form.message.trim(), '', `${t('site.contact.name')}: ${form.name.trim()}`, `${t('site.contact.school')}: ${form.school.trim()}`, `${t('site.contact.role')}: ${t(`site.contact.roles.${form.role as 'direccion'}`)}`].join('\n');
    return `mailto:${contactEmail()}?subject=${encodeURIComponent(t('site.contact.mailSubject'))}&body=${encodeURIComponent(body)}`;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.message.trim()) return setError(t('site.contact.required'));
    setError(null);
    setMailto(null);
    setStatus('sending');
    try {
      await publicSite.contact({ ...form, name: form.name.trim(), email: form.email.trim(), message: form.message.trim() });
      setStatus('sent');
    } catch (err) {
      if (contactEmail()) {
        setError(t('site.contact.failed'));
        setMailto(mailtoLink());
      } else {
        setError(messageForError(err, t('errors.generic')));
      }
      setStatus('idle');
    }
  }

  return (
    <SiteLayout>
      <div className={styles.content}>
        <h1 className={styles.displayTitle}>{t('site.contact.title')}</h1>
        <p className={styles.lead}>{t('site.contact.subtitle')}</p>
        {status === 'sent' ? (
          <p role="status" className={styles.lead}>
            {t('site.contact.sent')}
          </p>
        ) : (
          <Card>
            <form onSubmit={onSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
              <TextField label={t('site.contact.name')} autoComplete="name" value={form.name} onChange={set('name')} />
              <TextField label={t('site.contact.email')} type="email" autoComplete="email" value={form.email} onChange={set('email')} />
              <TextField label={t('site.contact.school')} autoComplete="organization" value={form.school} onChange={set('school')} />
              <Select
                label={t('site.contact.role')}
                value={form.role}
                onChange={set('role')}
                options={(['direccion', 'docente', 'familia', 'otro'] as const).map((r) => ({ value: r, label: t(`site.contact.roles.${r}`) }))}
              />
              <TextArea label={t('site.contact.message')} rows={5} value={form.message} onChange={set('message')} />
              {error && (
                <FormError>
                  {error}{' '}
                  {mailto && <a href={mailto}>{t('site.contact.mailto', { email: contactEmail() })}</a>}
                </FormError>
              )}
              <Muted>{t('site.contact.consent')}</Muted>
              <div>
                <Button type="submit" loading={status === 'sending'}>
                  {t('site.contact.send')}
                </Button>
              </div>
            </form>
          </Card>
        )}
      </div>
    </SiteLayout>
  );
}

/** Placeholder legal pages: the real text comes from the privacy/legal owner (OPS-06). */
export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const { t, locale } = useI18n();
  return (
    <SiteLayout>
      <div className={styles.content}>
        <h1 className={styles.displayTitle}>{t(kind === 'privacy' ? 'site.legal.privacyTitle' : 'site.legal.termsTitle')}</h1>
        <p className={styles.draft} role="note">
          {t('site.legal.draft')}
        </p>
        <Muted>{t('site.legal.updated', { date: formatDate(new Date('2026-09-29T12:00:00'), locale) })}</Muted>
        {kind === 'privacy' ? (
          <div className={styles.prose}>
            <h2>¿Qué datos usamos?</h2>
            <ul>
              <li>
                <strong>Datos de la cuenta:</strong> nombre, correo, escuela, grado y grupo. Las cuentas las crea la escuela.
              </li>
              <li>
                <strong>Preguntas a los agentes:</strong> lo que cada estudiante pregunta y lo que el agente responde.{' '}
                <strong>Sus docentes pueden ver esas preguntas</strong>, por ejemplo en el Monitor y en la Sesión en vivo de su clase.
              </li>
              <li>
                <strong>Trabajo escolar:</strong> las tareas, quizzes y archivos que se entregan, y sus calificaciones.
              </li>
            </ul>
            <h2>¿Quién procesa los datos?</h2>
            <p>
              ArcadIA presta el servicio a la escuela con proveedores de infraestructura (servidores y almacenamiento).{' '}
              <strong>Un proveedor externo de inteligencia artificial procesa el texto de las preguntas y de los trabajos entregados</strong> para
              responder y para proponer calificaciones. Hoy lo hacemos a través de OpenRouter; los proveedores se nombrarán en la versión final de
              este aviso.
            </p>
            <h2>¿Cuánto tiempo los guardamos?</h2>
            <p>El plazo de conservación se definirá en el aviso de privacidad final.</p>
            <h2>Menores de edad</h2>
            <p>La escuela es responsable de recabar el consentimiento de madres, padres o personas tutoras de estudiantes menores de edad.</p>
            <h2>Tus derechos</h2>
            <p>
              Puedes pedir acceso, corrección o eliminación de tus datos a través de tu escuela. Si eres madre, padre o persona tutora, también puedes
              retirar tu consentimiento a través de la escuela.
            </p>
          </div>
        ) : (
          <div className={styles.prose}>
            <h2>Uso de la plataforma</h2>
            <p>ArcadIA se ofrece a escuelas, que crean las cuentas de sus docentes y estudiantes.</p>
            <h2>Contenido generado por IA</h2>
            <p>
              Los agentes se basan en los libros de texto y pueden contener errores. Las calificaciones que propone la IA también pueden tener
              errores; tu docente puede revisarlas y ajustarlas.
            </p>
          </div>
        )}
      </div>
    </SiteLayout>
  );
}

export const SecundariaPage = () => <LevelPage level="secundaria" />;
export const PreparatoriaPage = () => <LevelPage level="preparatoria" />;
export const PrivacyPage = () => <LegalPage kind="privacy" />;
export const TermsPage = () => <LegalPage kind="terms" />;
