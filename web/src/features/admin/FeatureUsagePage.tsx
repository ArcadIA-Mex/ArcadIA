import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { admin } from '@/api';
import { useAuth } from '@/auth';
import { formatNumber, useI18n } from '@/i18n';
import { Button, EmptyState, QueryState, Select } from '@/ui';
import { TeacherFrame } from '@/features/teacher/TeacherFrame';
import { USAGE_FEATURES, type UsageFeature, type UsageOrigin } from '../../../../shared/featureUsage';
import styles from './featureUsage.module.css';
export function FeatureUsagePage() {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const [days, setDays] = useState(7);
  const [feature, setFeature] = useState<UsageFeature | ''>('');
  const [origin, setOrigin] = useState<UsageOrigin | ''>('');
  const report = useQuery({ queryKey: ['admin', 'feature-usage', user?.schoolId, user?.id, days, feature], queryFn: () => admin.featureUsage(days, feature || undefined), enabled: user?.role === 'admin' });
  return <TeacherFrame surface title={t('featureUsage.title')} subtitle={t('featureUsage.subtitle')}>
    <div className={styles.filters}>
      <Select label={t('featureUsage.period')} value={days} onChange={event => setDays(Number(event.target.value))} options={[1, 7, 14, 30].map(n => ({ value: String(n), label: t('featureUsage.days', { count: n }) }))} />
      <Select label={t('featureUsage.function')} value={feature} onChange={event => setFeature(event.target.value as UsageFeature | '')} options={[{ value: '', label: t('featureUsage.all') }, ...USAGE_FEATURES.map(value => ({ value, label: t(`featureUsage.feature.${value}`) }))]} />
      <Select label={t('featureUsage.source')} value={origin} onChange={event => setOrigin(event.target.value as UsageOrigin | '')} options={[{ value: '', label: t('featureUsage.both') }, { value: 'ui', label: t('featureUsage.origin.ui') }, { value: 'server', label: t('featureUsage.origin.server') }]} />
      <Button variant="secondary" loading={report.isFetching} icon={<RefreshCw size={16} />} onClick={() => void report.refetch()}>{t('featureUsage.refresh')}</Button>
    </div>
    <p className={styles.note}>{t('featureUsage.explanation')}</p>
    <QueryState query={report}>{data => {
      const summary = data.summary.filter(row => !origin || row.origin === origin);
      const daily = data.daily.filter(row => !origin || row.origin === origin);
      return <>
        <p className={styles.note}>{t('featureUsage.retention', { count: data.retentionDays })}</p>
        {!summary.length ? <EmptyState title={t('featureUsage.empty')} text={t('featureUsage.coverage')} /> : <div className={styles.columns}>
          <section aria-labelledby="usage-summary-title"><h2 id="usage-summary-title">{t('featureUsage.actions')}</h2><dl className={styles.rows}>{summary.map(row => <div key={`${row.feature}:${row.origin}:${row.action}`}>
            <dt><strong>{t(`featureUsage.feature.${row.feature}`)}</strong><span>{t(`featureUsage.action.${row.action}`)} · {t(`featureUsage.origin.${row.origin}`)}</span></dt>
            <dd>{formatNumber(row.count, locale)}</dd>
          </div>)}</dl></section>
          <section aria-labelledby="usage-daily-title"><h2 id="usage-daily-title">{t('featureUsage.daily')}</h2><p className={styles.note}>{t('featureUsage.timezone')}</p><dl className={styles.rows}>{daily.map(row => <div key={`${row.day}:${row.origin}`}>
            <dt><time dateTime={row.day}>{row.day}</time><span>{t(`featureUsage.origin.${row.origin}`)}</span></dt><dd>{formatNumber(row.count, locale)}</dd>
          </div>)}</dl></section>
        </div>}
      </>;
    }}</QueryState>
  </TeacherFrame>;
}
