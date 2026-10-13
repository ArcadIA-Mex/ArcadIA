import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ShieldCheck } from 'lucide-react';
import { useI18n } from '@/i18n';
import { Logo } from '@/ui';
import styles from './AuthLayout.module.css';

export function AuthLayout({ title, subtitle, children }: { title?: string; subtitle: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <Link to="/" aria-label="ArcadIA">
          <Logo height={68} />
        </Link>
        <div className={styles.heading}>
          {title && <h1 className={styles.title}>{title}</h1>}
          <p className={styles.subtitle}>{subtitle}</p>
        </div>
        {children}
      </div>
      <p className={styles.footer}>
        <ShieldCheck size={14} color="var(--color-primary-strong)" aria-hidden />
        {t('auth.secure')}
      </p>
    </main>
  );
}

export { styles as authStyles };
