import type { ReactNode } from 'react';
import { LanguageSelect } from '@/app/shell/LanguageSelect';
import { useI18n } from '@/i18n';
import { Logo } from '@/ui';
import styles from './site.module.css';

/**
 * Header + footer for public pages. Uses plain <a> links so it renders on the
 * Cloudflare Worker (no router) as well as in the browser app.
 */
export function SiteLayout({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <a href="/" aria-label="ArcadIA">
          <Logo height={41} />
        </a>
        <nav className={styles.headerActions} aria-label={t('nav.main')}>
          <LanguageSelect />
          <a href="/ingresar" className={`${styles.pill} ${styles.pillOutline}`}>
            {t('site.nav.login')}
          </a>
          <a href="/registro" className={`${styles.pill} ${styles.pillSolid}`}>
            {t('site.nav.register')}
          </a>
        </nav>
      </header>
      <main id="contenido">{children}</main>
      <footer className={styles.footer}>
        <ul className={styles.footerLinks}>
          <li>
            <a href="/privacidad">{t('site.footer.privacy')}</a>
          </li>
          <li>
            <a href="/terminos">{t('site.footer.terms')}</a>
          </li>
          <li>
            <a href="/precios">{t('site.footer.pricing')}</a>
          </li>
          <li>
            <a href="/contacto">{t('site.footer.contact')}</a>
          </li>
        </ul>
        <hr className={styles.footerRule} />
        <div className={styles.footerBottom}>
          <span>{t('site.footer.rights')}</span>
          <span className={styles.footerSep}>{t('site.footer.sep')}</span>
        </div>
      </footer>
    </div>
  );
}
