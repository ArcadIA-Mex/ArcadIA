import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { privacyAck } from '@/api/proposed';
import { useI18n } from '@/i18n';
import { Button, Dialog, FormError } from '@/ui';
import { PRIVACY_NOTICE_VERSION } from './version';
import { MVP_MODE } from '@/lib/env';
import { useAuth } from '@/auth';

const ACK_QUERY = ['me', 'privacy-ack'] as const;

/**
 * One-time privacy summary for students, shown after login until they acknowledge the
 * current version. If the check fails the app keeps working; it is asked again next time.
 */
export function PrivacyNotice() {
  const { t } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const summaryKey = `arcadia.privacy-summary.${user?.id}.${PRIVACY_NOTICE_VERSION}`;
  const [dismissed, setDismissed] = useState(() => {
    try { return MVP_MODE && window.sessionStorage.getItem(summaryKey) === '1'; } catch { return false; }
  });
  const dismiss = () => {
    setDismissed(true);
    if (MVP_MODE) { try { window.sessionStorage.setItem(summaryKey, '1'); } catch { /* Still works for this view. */ } }
  };
  const ack = useQuery({ queryKey: ACK_QUERY, queryFn: () => privacyAck.get(), staleTime: Infinity, retry: false, enabled: !MVP_MODE });
  const save = useMutation({
    mutationFn: () => privacyAck.acknowledge(PRIVACY_NOTICE_VERSION),
    onSuccess: (r) => qc.setQueryData(ACK_QUERY, r),
  });

  const open = !dismissed && (MVP_MODE || (ack.isSuccess && ack.data.version !== PRIVACY_NOTICE_VERSION));

  return (
    <Dialog
      open={open}
      onClose={dismiss}
      title={t('privacyNotice.title')}
      actions={
        <Button onClick={() => MVP_MODE ? dismiss() : save.mutate()} loading={save.isPending}>
          {t('privacyNotice.ok')}
        </Button>
      }
    >
      <p>{t('privacyNotice.intro')}</p>
      {MVP_MODE && <p>{t('mvp.privacySummary')}</p>}
      <ul style={{ margin: 'var(--space-3) 0', paddingLeft: 'var(--space-5)', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
        <li>{t('privacyNotice.point1')}</li>
        <li>{t('privacyNotice.point2')}</li>
        <li>{t('privacyNotice.point3')}</li>
      </ul>
      <a href="/privacidad" target="_blank" rel="noopener">
        {t('privacyNotice.more')}
      </a>
      {save.isError && (
        <FormError style={{ marginTop: 'var(--space-3)' }}>
          {t('privacyNotice.failed')}
        </FormError>
      )}
    </Dialog>
  );
}
