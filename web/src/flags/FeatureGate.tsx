import type { ReactNode } from 'react';
import { Suspense } from 'react';
import type { FeatureKey } from '@/api/proposed';
import { NotFound } from '@/app/pages/SystemPages';
import { useI18n } from '@/i18n';
import { CenteredSpinner } from '@/ui';
import { ComingSoonPage } from './ComingSoonPage';
import { useFeature } from './useFeature';

/**
 * Renders `children` only when the school has the feature 'on'. Pass a React.lazy page as
 * the child so its chunk and queries never load for 'soon' or 'off'.
 */
export function FeatureGate({ feature, children }: { feature: FeatureKey; children: ReactNode }) {
  const { t } = useI18n();
  const { state, ready } = useFeature(feature);
  if (!ready) return <CenteredSpinner label={t('ui.loading')} />;
  if (state === 'off') return <NotFound />;
  if (state === 'soon') return <ComingSoonPage feature={feature} />;
  return <Suspense fallback={<CenteredSpinner label={t('ui.loading')} />}>{children}</Suspense>;
}
