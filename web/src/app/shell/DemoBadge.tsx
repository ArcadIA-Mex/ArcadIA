import { RotateCcw } from 'lucide-react';
import { useI18n } from '@/i18n';
import { Badge, Button, useConfirm } from '@/ui';
import styles from './AppShell.module.css';

/** Demo Day builds only: says the data is not real and lets the presenter start over. */
export function DemoBadge() {
  const { t } = useI18n();
  const confirm = useConfirm();
  // Checked inline (not via DEMO_MODE) so other builds drop this code and its mock import.
  if (import.meta.env.PUBLIC_DEMO !== '1') return null;

  async function onReset() {
    if (!(await confirm({ title: t('demo.resetTitle'), message: t('demo.resetBody'), confirmLabel: t('demo.reset'), destructive: true }))) return;
    const { resetDemoState } = await import('@/mocks/demo');
    resetDemoState();
    window.location.reload();
  }

  return (
    <div className={styles.demo}>
      <span className={styles.demoWide} title={t('demo.badgeHint')}>
        <Badge tone="warning">{t('demo.badge')}</Badge>
      </span>
      <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={onReset} aria-label={t('demo.reset')} title={t('demo.reset')}>
        <span className={styles.demoWide}>{t('demo.reset')}</span>
      </Button>
    </div>
  );
}
