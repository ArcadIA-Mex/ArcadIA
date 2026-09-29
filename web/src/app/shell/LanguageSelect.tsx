import { Languages } from 'lucide-react';
import type { Locale } from '@/i18n';
import { useI18n } from '@/i18n';
import styles from './AppShell.module.css';

export function LanguageSelect() {
  const { locale, setLocale, t } = useI18n();
  return (
    <label className={styles.lang}>
      <Languages size={16} aria-hidden />
      <span className="sr-only">{t('nav.language')}</span>
      <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
        <option value="es">ES</option>
        <option value="en">EN</option>
      </select>
    </label>
  );
}
