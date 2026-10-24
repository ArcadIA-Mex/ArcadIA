import type { CSSProperties, ReactNode } from 'react';
import classroom from '@/assets/photos/classroom.jpg';
import mascotPrepa from '@/assets/brand/mascot-preparatoria.png';
import mascotSecu from '@/assets/brand/mascot-secundaria.png';
import sparkle from '@/assets/brand/sparkle.svg';
import { cx } from './cx';
import styles from './Hero.module.css';

export type HeroTone = 'mint' | 'pink';

interface HeroProps {
  title: string;
  subtitle?: ReactNode;
  /** Shown above the title (breadcrumbs). */
  above?: ReactNode;
  /** Shown under the subtitle (stepper, tabs). */
  children?: ReactNode;
  /** Decoration on the right; hidden on small screens. */
  art?: ReactNode;
  tone?: HeroTone;
  /** Draws the three Figma "spark" dashes next to the title. */
  sparkle?: boolean;
}

/**
 * Page heading on a full-width colored band (Figma in-app screens). The band reaches past
 * the heading by `overlap` px so the first row of cards sits half on it.
 */
export function HeroBand({ overlap = 120, tone = 'mint', ...props }: HeroProps & { overlap?: number }) {
  return (
    <header className={cx(styles.band, styles[tone])} style={{ '--hero-overlap': `${overlap}px` } as CSSProperties}>
      <HeroText {...props} />
      {props.art && <div className={styles.art} aria-hidden>{props.art}</div>}
    </header>
  );
}

/** Same heading inside a rounded card, for screens where the hero sits in a column. */
export function HeroCard({ tone = 'mint', ...props }: HeroProps) {
  return (
    <header className={cx(styles.card, styles[tone])}>
      <HeroText {...props} />
      {props.art && <div className={styles.art} aria-hidden>{props.art}</div>}
    </header>
  );
}

function HeroText({ title, subtitle, above, children, sparkle: withSparkle }: HeroProps) {
  return (
    <div className={styles.text}>
      {above}
      <h1 className={styles.title}>
        {withSparkle && <img src={sparkle} alt="" className={styles.sparkle} />}
        {title}
      </h1>
      {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      {children}
    </div>
  );
}

/** Mint pill, yellow circle and the classroom photo (teacher home, admin home). */
export function ClassroomArt({ compact }: { compact?: boolean }) {
  return (
    <span className={cx(styles.classroom, compact && styles.compact)}>
      <span className={styles.pill} />
      <span className={styles.circle} />
      <img src={classroom} alt="" className={styles.photo} />
    </span>
  );
}

/** Secundaria and preparatoria mascots (student home). */
export function MascotArt() {
  return (
    <span className={styles.mascots}>
      <img src={mascotPrepa} alt="" />
      <img src={mascotSecu} alt="" />
    </span>
  );
}

/** A photo with rounded corners (subject pages). */
export function PhotoArt({ src }: { src: string }) {
  return <img src={src} alt="" className={styles.photoArt} />;
}
