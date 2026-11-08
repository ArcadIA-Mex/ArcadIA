import { useEffect, type ReactNode } from 'react';
import { BackLink } from '@/ui';
import styles from './studentFrame.module.css';

type StudentFrameProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  back?: { to: string; label: string; current?: string };
  /** Wraps the content in the cream card used by the teacher subpages. */
  surface?: boolean;
};

/** Hero plus content for student pages that are not one of the Figma dashboards (agents, profile). */
export function StudentFrame({ title, subtitle, children, back, surface = false }: StudentFrameProps) {
  useEffect(() => { document.title = `ArcadIA · ${title}`; }, [title]);
  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          {back && <div className={styles.breadcrumb}><BackLink to={back.to} current={back.current}>{back.label}</BackLink></div>}
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <span className={styles.heroShape} aria-hidden="true" />
      </section>
      <div className={styles.content}>{surface ? <div className={styles.surface}>{children}</div> : children}</div>
    </div>
  );
}
