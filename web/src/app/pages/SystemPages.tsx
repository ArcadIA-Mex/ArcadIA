import { Link, useRouteError } from 'react-router';
import { useI18n } from '@/i18n';
import { reportError } from '@/lib/monitoring';
import { useEffect } from 'react';
import { buttonClass } from '@/ui';
import styles from './Pages.module.css';

export function NotFound() {
  const { t } = useI18n();
  return (
    <main className={styles.centerPage}>
      <h1>{t('errors.notFoundTitle')}</h1>
      <p>{t('errors.notFoundBody')}</p>
      <Link to="/" className={buttonClass('primary')}>
        {t('errors.backHome')}
      </Link>
    </main>
  );
}

export function RouteError() {
  const { t } = useI18n();
  const error = useRouteError();
  useEffect(() => reportError(error, { source: 'route' }), [error]);
  return (
    <main className={styles.centerPage} role="alert">
      <h1>{t('errors.crashTitle')}</h1>
      <p>{t('errors.crashBody')}</p>
      <Link to="/" className={buttonClass('primary')}>
        {t('errors.backHome')}
      </Link>
    </main>
  );
}
