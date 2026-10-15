import { useI18n } from '@/i18n';
import { Card, Muted, PageHeader } from '@/ui';

export function DeferredPage() {
  const { t } = useI18n();
  return <Card><PageHeader title={t('mvp.deferred')} /><Muted>{t('mvp.deferredBody')}</Muted></Card>;
}
