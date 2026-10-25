import { Printer } from 'lucide-react';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { BackLink, Button, Card, Stack } from '@/ui';
import styles from './consentForm.module.css';

/** Printable parental consent template (pending legal review). The school keeps the signed paper. */
export function ConsentFormPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const sections = ['what', 'data', 'who', 'ai', 'keep', 'rights'] as const;

  return (
    <Stack>
      <div data-print="hide">
        <BackLink to="/admin/usuarios">{t('consentForm.back')}</BackLink>
      </div>
      <p className={styles.draft} role="note">
        {t('consentForm.draft')}
      </p>
      <div data-print="hide">
        <Button icon={<Printer size={16} />} onClick={() => window.print()}>
          {t('consentForm.print')}
        </Button>
      </div>
      <Card className={styles.sheet}>
        <h1 className={styles.title}>{t('consentForm.title')}</h1>
        <dl className={styles.fields}>
          <dt>{t('consentForm.school')}</dt>
          <dd>{user?.schoolName ?? ''}</dd>
          <dt>{t('consentForm.student')}</dt>
          <dd className={styles.blank} />
          <dt>{t('consentForm.gradeGroup')}</dt>
          <dd className={styles.blank} />
        </dl>
        {sections.map((k) => (
          <section key={k} className={styles.section}>
            <h2>{t(`consentForm.${k}Title`)}</h2>
            <p>{t(`consentForm.${k}`)}</p>
          </section>
        ))}
        <p className={styles.small}>{t('consentForm.notice', { url: `${window.location.origin}/privacidad` })}</p>
        <p className={styles.authorize}>
          <span className={styles.box} aria-hidden /> {t('consentForm.authorize')}
        </p>
        <dl className={styles.fields}>
          <dt>{t('consentForm.guardian')}</dt>
          <dd className={styles.blank} />
          <dt>{t('consentForm.relation')}</dt>
          <dd className={styles.blank} />
          <dt>{t('consentForm.signature')}</dt>
          <dd className={styles.blank} />
          <dt>{t('consentForm.date')}</dt>
          <dd className={styles.blank} />
        </dl>
      </Card>
    </Stack>
  );
}
