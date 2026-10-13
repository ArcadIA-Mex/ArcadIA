import { BookOpen, RefreshCw, TriangleAlert } from 'lucide-react';
import type { SourceRef } from '@/api/proposed';
import { useI18n } from '@/i18n';
import { Button } from '@/ui';
import { formatSource } from './grounding';
import styles from './grounding.module.css';

/** The citations under a generated block. */
export function SourceList({ sources }: { sources: SourceRef[] }) {
  const { t } = useI18n();
  return (
    <ul className={styles.sources} aria-label={t('grounding.sources')}>
      {sources.map((s, i) => (
        <li key={i} className={styles.source}>
          <BookOpen size={12} aria-hidden />
          {formatSource(s, (book, page) => t('grounding.page', { book, page }))}
        </li>
      ))}
    </ul>
  );
}

/** Shown in place of a block that cites nothing (TCH-09): it stays hidden until regenerated. */
export function UngroundedBlock({ label, onRegenerate, loading }: { label: string; onRegenerate: () => void; loading?: boolean }) {
  const { t } = useI18n();
  return (
    <div className={styles.flag} role="note" aria-label={t('grounding.flaggedLabel', { label })}>
      <TriangleAlert size={18} aria-hidden />
      <div className={styles.flagText}>
        <strong>{t('grounding.flaggedTitle', { label })}</strong>
        <span>{t('grounding.flaggedBody')}</span>
      </div>
      <Button variant="secondary" size="sm" icon={<RefreshCw size={14} />} onClick={onRegenerate} loading={loading}>
        {t('grounding.regenerate')}
      </Button>
    </div>
  );
}
