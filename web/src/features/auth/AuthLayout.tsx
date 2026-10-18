import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ShieldCheck } from 'lucide-react';
import { LanguageSelect } from '@/app/shell/LanguageSelect';
import siteStyles from '@/features/site/site.module.css';
import { useI18n } from '@/i18n';
import { Logo } from '@/ui';
import styles from './AuthLayout.module.css';

/** Figma login-page 357:1026 / Registration Page 357:1070: site header, card over soft shapes. */
export function AuthLayout({ title, subtitle, children }: { title?: string; subtitle: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className={styles.shell}>
      <header className={siteStyles.header}>
        <Link to="/" aria-label="ArcadIA">
          <Logo height={41} />
        </Link>
        <nav className={siteStyles.headerActions} aria-label={t('nav.main')}>
          <LanguageSelect />
          <Link to="/ingresar" className={`${siteStyles.pill} ${siteStyles.pillOutline}`}>
            {t('site.nav.login')}
          </Link>
          <Link to="/registro" className={`${siteStyles.pill} ${siteStyles.pillSolid}`}>
            {t('site.nav.register')}
          </Link>
        </nav>
      </header>
      <main className={styles.page}>
        <span className={styles.circle} aria-hidden />
        <div className={styles.stage}>
          <span className={styles.panel} aria-hidden />
          <div className={styles.card}>
            <Link to="/" aria-label="ArcadIA">
              <Logo height={56} />
            </Link>
            <div className={styles.heading}>
              {title && <h1 className={styles.title}>{title}</h1>}
              <p className={styles.subtitle}>{subtitle}</p>
            </div>
            {children}
          </div>
        </div>
        <p className={styles.footer}>
          <ShieldCheck size={14} color="var(--color-primary-strong)" aria-hidden />
          {t('auth.secure')}
        </p>
      </main>
    </div>
  );
}

export { styles as authStyles };
