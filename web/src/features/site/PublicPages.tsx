import { Link, useSearchParams } from 'react-router';
import { useI18n, formatDate } from '@/i18n';
import { Card, CardHeader, buttonClass } from '@/ui';
import { SiteLayout, siteStyles as s } from './SiteLayout';
import { ContactForm } from './ContactForm';
import { SchoolPage } from './SchoolPage';
export function LevelPage({level}: {level:'secundaria'|'preparatoria'}) {
  const {t} = useI18n();
  return <SiteLayout><div className={s.content}><h1>{t(`site.level.${level}Title`)}</h1><p className={s.lead}>{t(`site.level.${level}Body`)}</p><ul className={s.checkList}>{(['point1','point2','point3'] as const).map(key => <li key={key}>{t(`site.level.${key}`)}</li>)}</ul><div className={s.headerActions}><Link to="/ingresar" className={`${buttonClass('secondary')} ${s.pill} ${s.outline}`}>{t('site.level.login')}</Link><Link to="/registro" className={`${buttonClass()} ${s.pill}`}>{t('site.level.register')}</Link></div></div></SiteLayout>;
}
export function PricingPage() {
  const {t} = useI18n();
  return <SiteLayout><div className={s.content}><h1>{t('site.pricing.title')}</h1><p className={s.lead}>{t('site.pricing.subtitle')}</p><div className={s.plans}>{(['pilot','school','network'] as const).map(key => <Card key={key}><CardHeader title={t(`site.pricing.${key}`)} /><p>{t(`site.pricing.${key}Body`)}</p></Card>)}</div><Card><CardHeader title={t('site.pricing.includes')} /><ul className={s.checkList}>{(['feature1','feature2','feature3'] as const).map(key => <li key={key}>{t(`site.pricing.${key}`)}</li>)}</ul></Card><div><Link to="/contacto" className={`${buttonClass()} ${s.pill}`}>{t('site.pricing.cta')}</Link></div></div></SiteLayout>;
}
export function ContactPage() {
  const [params] = useSearchParams();
  const {t} = useI18n();
  if (params.get('tipo') === 'escuela') return <SchoolPage />;
  return <SiteLayout><div className={s.content}><h1>{t('site.contact.title')}</h1><p className={s.lead}>{t('site.contact.subtitle')}</p><Card><ContactForm /></Card></div></SiteLayout>;
}
export function LegalPage({kind}: {kind:'privacy'|'terms'}) {
  const {t,locale} = useI18n();
  return <SiteLayout><div className={s.content}><h1>{t(kind === 'privacy' ? 'site.legal.privacyTitle' : 'site.legal.termsTitle')}</h1><p role="note">{t('site.legal.draft')}</p><p>{t('site.legal.updated',{date:formatDate(new Date('2026-09-29T12:00:00'),locale)})}</p>
    <div className={s.prose}>{kind === 'privacy' ? <><h2>{t('v2.legalData')}</h2><ul>{(['legalAccount','legalQuestions','legalWork','legalAttachments'] as const).map(key => <li key={key}>{t(`v2.${key}`)}</li>)}</ul>{(['legalProcessor','legalRetention','legalMinors','legalRights'] as const).map(key => <section key={key}><h2>{t(`v2.${key}`)}</h2><p>{t(`v2.${key}Body`)}</p></section>)}</> : <>{(['termsUse','termsAI'] as const).map(key => <section key={key}><h2>{t(`v2.${key}`)}</h2><p>{t(`v2.${key}Body`)}</p></section>)}</>}</div>
  </div></SiteLayout>;
}
