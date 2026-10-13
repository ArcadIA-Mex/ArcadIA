import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { privacyAck } from '@/api/proposed';
import { useI18n } from '@/i18n';
import { Button, Dialog, FormError } from '@/ui';
import { PRIVACY_NOTICE_VERSION } from './version';

const ACK_QUERY = ['me', 'privacy-ack'] as const;

/**
 * One-time privacy summary for students, shown after login until they acknowledge the
 * current version. If the check fails the app keeps working; it is asked again next time.
 */
export function PrivacyNotice() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [dismissed, setDismissed] = useState(false);
  const ack = useQuery({ queryKey: ACK_QUERY, queryFn: () => privacyAck.get(), staleTime: Infinity, retry: false });
  const save = useMutation({
    mutationFn: () => privacyAck.acknowledge(PRIVACY_NOTICE_VERSION),
    onSuccess: (r) => qc.setQueryData(ACK_QUERY, r),
  });

  const open = !dismissed && ack.isSuccess && ack.data.version !== PRIVACY_NOTICE_VERSION;

  return (
    <Dialog
      open={open}
      onClose={() => setDismissed(true)}
      title={t('privacyNotice.title')}
      actions={
        <Button onClick={() => save.mutate()} loading={save.isPending}>
          {t('privacyNotice.ok')}
        </Button>
      }
    >
      <p>{t('privacyNotice.intro')}</p>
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
