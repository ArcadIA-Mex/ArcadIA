import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import styles from './Layout.module.css';

export function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className={styles.back}>
      <ArrowLeft size={16} aria-hidden />
      <span>{children}</span>
    </Link>
  );
}
