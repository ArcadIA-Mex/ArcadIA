import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import styles from './workflowCard.module.css';

type WorkflowCardProps = {
  to: string;
  title: string;
  description: string;
  image: string;
  tint: 'mint' | 'lavender' | 'coral' | 'yellow';
};

/** Shared navigation card for resource and activity choices. */
export function WorkflowCard({ to, title, description, image, tint }: WorkflowCardProps) {
  return (
    <Link to={to} className={`${styles.card} ${styles[tint]}`}>
      <div className={styles.content}>
        <img className={styles.image} src={image} alt="" />
        <div className={styles.copy}>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
      </div>
      <ChevronRight className={styles.chevron} size={24} aria-hidden="true" />
    </Link>
  );
}
