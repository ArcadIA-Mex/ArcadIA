import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ArrowRight, Check, ChevronRight } from 'lucide-react';
import sparkle from '@/assets/brand/sparkle.svg';
import { cx } from './cx';
import styles from './Panels.module.css';

/** Side panel with a title and a "Ver todas →" link (Figma "Próxima tarea", "Asistente IA"). */
export function SideCard({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: { to: string; label: string };
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx(styles.side, className)}>
      <div className={styles.sideHead}>
        <h2 className={styles.sideTitle}>{title}</h2>
        {action && (
          <Link to={action.to} className={styles.viewAll}>
            {action.label}
            <ArrowRight size={18} aria-hidden />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export type RowTint = 'coral' | 'mint' | 'yellow' | 'lavender' | 'sage';

/** One row in a side panel: tinted icon box, title, meta line and a chevron. */
export function SideRow({
  icon,
  tint = 'coral',
  title,
  meta,
  to,
  onClick,
  active,
}: {
  icon: ReactNode;
  tint?: RowTint;
  title: ReactNode;
  meta?: ReactNode;
  to?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const body = (
    <>
      <span className={cx(styles.rowIcon, styles[`tint_${tint}`])} aria-hidden>
        {icon}
      </span>
      <span className={styles.rowText}>
        <span className={styles.rowTitle}>{title}</span>
        {meta && <span className={styles.rowMeta}>{meta}</span>}
      </span>
      <ChevronRight size={18} className={styles.chevron} aria-hidden />
    </>
  );
  if (to) {
    return (
      <Link to={to} className={styles.row}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className={styles.row} onClick={onClick} aria-pressed={active}>
        {body}
      </button>
    );
  }
  return <div className={styles.row}>{body}</div>;
}

export function SideList({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <ul className={styles.sideList} aria-label={label}>
      {children}
    </ul>
  );
}

/** Yellow call-to-action card (Figma "Explora con IA"). */
export function PromoCard({ title, text, action, children }: { title: string; text: string; action: ReactNode; children?: ReactNode }) {
  return (
    <section className={styles.promo}>
      <img src={sparkle} alt="" className={styles.promoSparkle} />
      <h2 className={styles.promoTitle}>{title}</h2>
      <p className={styles.promoText}>{text}</p>
      {children}
      {action}
      <span className={styles.promoCircle} aria-hidden />
    </section>
  );
}

export type SubjectTint = 'lavender' | 'mint' | 'pink' | 'cream';
export const SUBJECT_TINTS: SubjectTint[] = ['lavender', 'mint', 'pink', 'cream'];

/** Tinted card in the home grids: title, optional photo, progress or meta, chevron. */
export function SubjectCard({
  to,
  title,
  tint,
  image,
  meta,
  progress,
}: {
  to: string;
  title: string;
  tint: SubjectTint;
  image?: string;
  meta?: ReactNode;
  /** 0..1, drawn as the colored bar under the title. */
  progress?: number;
}) {
  return (
    <Link
      to={to}
      className={styles.subject}
      style={{ '--subject-bg': `var(--subject-${tint})`, '--subject-bar': `var(--subject-${tint}-bar)` } as CSSProperties}
    >
      <span className={styles.subjectTop}>
        <span className={styles.subjectTitle}>{title}</span>
        {image && <img src={image} alt="" className={styles.subjectImage} />}
      </span>
      <span className={styles.subjectFoot}>
        {progress !== undefined && (
          <span className={styles.subjectBar} aria-hidden>
            <span style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }} />
          </span>
        )}
        {meta && <span className={styles.subjectMeta}>{meta}</span>}
        <ChevronRight size={22} className={styles.subjectChevron} aria-hidden />
      </span>
    </Link>
  );
}

export interface Crumb {
  label: string;
  to?: string;
}

/** "← Mis materias > Ética… > Unidad" trail above a page title. */
export function Breadcrumbs({ label, items }: { label: string; items: Crumb[] }) {
  return (
    <nav aria-label={label} className={styles.crumbs}>
      <ol>
        {items.map((c, i) => (
          <li key={`${c.label}-${i}`}>
            {i === 0 && <ArrowLeft size={16} aria-hidden />}
            {i > 0 && <ChevronRight size={16} aria-hidden className={styles.crumbSep} />}
            {c.to ? (
              <Link to={c.to}>{c.label}</Link>
            ) : (
              <span aria-current="page">{c.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Numbered steps joined by lines (Figma "Nueva tarea": Configuración — Contenido — Revisar y publicar). */
export function Stepper({ label, steps, current }: { label: string; steps: string[]; current: number }) {
  return (
    <ol className={styles.stepper} aria-label={label}>
      {steps.map((s, i) => (
        <li key={s} className={cx(styles.step, i < current && styles.stepDone, i === current && styles.stepCurrent)} aria-current={i === current ? 'step' : undefined}>
          <span className={styles.stepDot}>{i < current ? <Check size={20} aria-hidden /> : i + 1}</span>
          <span className={styles.stepLabel}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

/** Main column and a 368px side column (Figma home and subject screens). */
export function PageColumns({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className={styles.columns}>
      <div className={styles.mainCol}>{main}</div>
      <aside className={styles.sideCol}>{side}</aside>
    </div>
  );
}

/** Section title with an optional "Ver todas →" link. */
export function SectionHead({ title, action, id }: { title: string; action?: { to: string; label: string }; id?: string }) {
  return (
    <div className={styles.sectionHead}>
      {title && (
        <h2 id={id} className={styles.sectionTitle}>
          {title}
        </h2>
      )}
      {action && (
        <Link to={action.to} className={styles.viewAll}>
          {action.label}
          <ArrowRight size={18} aria-hidden />
        </Link>
      )}
    </div>
  );
}
