import { Link } from 'react-router';
import { useI18n } from '@/i18n';
import { SiteLayout, siteStyles as s } from '@/features/site/SiteLayout';

export function NotFound() {
  const {t} = useI18n();
  return <SiteLayout><div className={s.content}><h1>{t('v2.notFound')}</h1><Link to="/">{t('v2.backHome')}</Link></div></SiteLayout>;
}
