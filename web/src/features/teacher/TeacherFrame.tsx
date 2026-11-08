import { useEffect, type ReactNode } from 'react';
import { useI18n } from '@/i18n';
import { BackLink, Skeleton } from '@/ui';
import styles from './teacherFrame.module.css';

type TeacherFrameProps = {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  className?: string;
  back?: { to: string; label: string; current: string };
  surface?: boolean;
  actions?: ReactNode;
  heroFooter?: ReactNode;
};

/** Shared full-width frame used by the primary teacher destinations. */
export function TeacherFrame({ title, subtitle, children, className = '', back, surface = false, actions, heroFooter }: TeacherFrameProps) {
  useEffect(() => { document.title = `ArcadIA · ${title}`; }, [title]);
  return (
    <div className={`${styles.page} ${className}`}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          {back && <div className={styles.breadcrumb}><BackLink to={back.to} current={back.current}>{back.label}</BackLink></div>}
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
          {heroFooter}
        </div>
        <span className={styles.heroShape} aria-hidden="true" />
      </section>
      <div className={styles.content}>
        {surface ? <div className={styles.surface}>
          {actions && <div className={styles.toolbar}>{actions}</div>}
          {children}
        </div> : children}
      </div>
    </div>
  );
}

/** The same frame with placeholder shapes, shown while a page's code or data is still loading. */
export function TeacherFrameSkeleton() {
  const { t } = useI18n();
  return (
    <div className={styles.page} role="status" aria-busy="true" aria-label={t('ui.loading')}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <Skeleton width="min(420px, 70%)" height={48} />
          <div className={styles.skeletonLine}><Skeleton width="min(560px, 90%)" height={24} /></div>
        </div>
        <span className={styles.heroShape} aria-hidden="true" />
      </section>
      <div className={styles.content}>
        <div className={styles.surface}>
          <Skeleton height={56} />
          <Skeleton height={180} />
          <Skeleton height={180} />
        </div>
      </div>
    </div>
  );
}
