import logo from '@/assets/figma/logo.png';
import { APP_NAME } from '@/global';
import styles from './Primitives.module.css';

/** Figma 332:609: the source is a brand sheet, cropped to this wordmark slot. */
export function Logo({ large = false }: { large?: boolean }) {
  return <span className={styles.logo} style={large ? { width: 219.97, height: 67.597 } : undefined}><img src={logo} alt={APP_NAME} /></span>;
}
