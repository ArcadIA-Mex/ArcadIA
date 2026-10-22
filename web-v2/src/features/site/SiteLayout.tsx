import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useAuth, roleHome } from '@/auth';
import { useI18n } from '@/i18n';
import { Logo, buttonClass } from '@/ui';
import chevron from '@/assets/site/home/imgChevronDown.svg';
import social1 from '@/assets/site/home/imgIconContainer.svg';
import social2 from '@/assets/site/home/imgIconContainer1.svg';
import social3 from '@/assets/site/home/imgIconContainer2.svg';
import schoolSocial1 from '@/assets/site/school/imgIconContainer2.svg';
import schoolSocial2 from '@/assets/site/school/imgIconContainer3.svg';
import schoolSocial3 from '@/assets/site/school/imgIconContainer4.svg';
import footerLine from '@/assets/site/home/imgLine.svg';
import styles from './site.module.css';
export const siteStyles = styles;
export function LanguageSelect({ full = false }: { full?: boolean }) {
  const { locale, setLocale, t } = useI18n();
  return <label className={full ? styles.languageFull : styles.language}>
    <span className={full ? undefined : 'sr-only'}>{t('v2.language')}</span>
    <span className={styles.languageControl}><select aria-label={t('v2.language')} value={locale} onChange={e => setLocale(e.target.value === 'en' ? 'en' : 'es')}>
      <option value="es">{full ? 'Español' : 'ES'}</option><option value="en">{full ? 'English' : 'EN'}</option>
    </select><img src={chevron} alt="" /></span>
  </label>;
}
export function SiteHeader() {
  const { t } = useI18n();
  const { user } = useAuth();
  return <><a className={styles.skip} href="#main-content">{t('v2.skip')}</a><header className={styles.header}>
    <Link to={user ? roleHome(user.role) : '/'} aria-label={`ArcadIA · ${t('v2.home')}`}><Logo /></Link>
    <nav className={styles.headerActions} aria-label={t('v2.mainNav')}>
      {user ? <Link className={`${buttonClass('secondary')} ${styles.pill} ${styles.outline}`} to={`${roleHome(user.role)}/cuenta`}>{t('v2.settings')}</Link> : <>
        <Link className={`${buttonClass('secondary')} ${styles.pill} ${styles.outline}`} to="/ingresar">{t('site.nav.login')}</Link>
        <Link className={`${buttonClass()} ${styles.pill}`} to="/registro">{t('site.nav.register')}</Link>
      </>}
    </nav>
  </header></>;
}
export function SiteFooter({ school = false }: { school?: boolean }) {
  const { t } = useI18n();
  const columns = [
    {title: t('v2.product'), links: [[t('v2.tools'), '/secundaria'], [t('v2.safety'), '/privacidad'], [t('v2.schools'), '/contacto?tipo=escuela']]},
    {title: t('v2.company'), links: [[t('v2.about'), '/#escuelas'], [t('site.footer.contact'), '/contacto']]},
    {title: t('v2.resources'), links: [[t('v2.help'), '/contacto'], [t('site.footer.privacy'), '/privacidad'], [t('site.footer.terms'), '/terminos']]},
  ];
  return <footer className={styles.footer}><div className={styles.footerTop}>
    <div className={styles.footerBrand}><p>{t('v2.heroBody')}</p><div className={styles.socials} aria-hidden="true">
      {(school ? [schoolSocial1, schoolSocial2, schoolSocial3] : [social1, social2, social3]).map(src => <span key={src}><img src={src} alt="" /></span>)}
    </div></div>
    <nav className={styles.footerNav}>{columns.map(col => <div key={col.title}><h2>{col.title}</h2>{col.links.map(([label,to]) => <Link key={label} to={to!}>{label}</Link>)}</div>)}</nav>
    </div><div className={styles.footerRule}><img src={footerLine} alt="" /></div><div className={styles.footerBottom}><p>{t('site.footer.rights')}</p><p className={styles.sepBadge}><span />{t('v2.sepAligned')}</p></div>
  </footer>;
}
export function SiteLayout({ children, footer = true, school = false }: {children: ReactNode; footer?: boolean; school?: boolean}) {
  return <div className={`${styles.site} ${school ? styles.schoolSite : ''}`}><SiteHeader /><main id="main-content" tabIndex={-1}>{children}</main>{footer && <SiteFooter school={school} />}</div>;
}
