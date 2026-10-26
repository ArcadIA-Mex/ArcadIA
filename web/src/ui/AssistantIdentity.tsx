import mascot from '@/assets/brand/mascot-preparatoria.png';
import styles from './AssistantIdentity.module.css';

/** Shared identity shown with SabIA's answers. */
export function AssistantIdentity() {
  return <span className={styles.identity}><img src={mascot} alt="" aria-hidden="true"/><span>SabIA</span></span>;
}
