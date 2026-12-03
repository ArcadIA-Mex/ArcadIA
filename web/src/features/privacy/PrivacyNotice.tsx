import { useState } from 'react';
import { useI18n } from '@/i18n';
import { Button, Dialog } from '@/ui';
import { useAuth } from '@/auth';
import { PRIVACY_NOTICE_VERSION } from './version';

/**
 * Privacy summary for students, shown once per browser session for each notice version.
 * The backend doesn't record acknowledgements yet (see docs/ROADMAP.md), so this lives in sessionStorage.
 */
export function PrivacyNotice() {
  const { t } = useI18n();
  const { user } = useAuth();
  const summaryKey = `arcadia.privacy-summary.${user?.id}.${PRIVACY_NOTICE_VERSION}`;
  const [dismissed, setDismissed] = useState(() => {
    try { return window.sessionStorage.getItem(summaryKey) === '1'; } catch { return false; }
  });
  const dismiss = () => {
    setDismissed(true);
    try { window.sessionStorage.setItem(summaryKey, '1'); } catch { /* Still works for this view. */ }
  };

  return (
    <Dialog
      open={!dismissed}
      onClose={dismiss}
      title={t('privacyNotice.title')}
      actions={<Button onClick={dismiss}>{t('privacyNotice.ok')}</Button>}
    >
      <p>{t('privacyNotice.intro')}</p>
      <p>{t('mvp.privacySummary')}</p>
      <ul style={{ margin: 'var(--space-3) 0', paddingLeft: 'var(--space-5)', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
        <li>{t('privacyNotice.point1')}</li>
        <li>{t('privacyNotice.point2')}</li>
        <li>{t('privacyNotice.point3')}</li>
        <li>{t('privacyNotice.point4')}</li>
        <li>{t('privacyNotice.point5')}</li>
      </ul>
      <a href="/privacidad" target="_blank" rel="noopener">
        {t('privacyNotice.more')}
      </a>
    </Dialog>
  );
}
