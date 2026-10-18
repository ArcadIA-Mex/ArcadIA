import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { Tag } from './Tag';
import styles from './Primitives.module.css';

/** Figma 313:884, composed as a semantic article with a real destination link. */
export function ContentCard({ title, body, category, href, linkLabel, media }: {
  title: string; body: string; category: string; href: string; linkLabel: string; media?: ReactNode;
}) {
  return <article className={styles.contentCard}>
    <div className={styles.media}>{media ?? <Icon name="book" />}</div>
    <div className={styles.cardBody}>
      <Tag>{category}</Tag><h3>{title}</h3><p>{body}</p>
      <a className={styles.cardLink} href={href}>{linkLabel}<Icon name="arrowRight" /></a>
    </div>
  </article>;
}
