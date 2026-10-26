import { Link } from 'react-router';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import styles from './Layout.module.css';

export function BackLink({ to, children, current }: { to: string; children: string; current?: string }) {
  return (
    <Link to={to} className={styles.back}>
      <ArrowLeft size={24} aria-hidden />
      <span>{children}</span>
      {current && <><ChevronRight size={24} aria-hidden /><span className={styles.backCurrent}>{current}</span></>}
    </Link>
  );
}
