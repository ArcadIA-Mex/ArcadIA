import { useEffect, useMemo } from 'react';
import { useAuth } from '@/auth';
import { trackUsage } from '@/lib/featureUsage';
import type { UsageFeature } from '../../../../shared/featureUsage';
/** Records one view per mount and scope. Pass `enabled: false` to skip it, since hooks can't be called conditionally. */
export function useFeatureView(feature: UsageFeature, scope = '', enabled = true) {
  const { user } = useAuth();
  const event = useMemo(() => {
    if (!user?.id || !user?.schoolId) return null;
    try { return { id: crypto.randomUUID(), feature, scope }; } catch { return null; }
  }, [feature, scope, user?.id, user?.schoolId]);
  useEffect(() => {
    if (enabled && user?.role === 'docente' && event) void trackUsage(event.feature, 'view', event.id);
  }, [enabled, user?.role, user?.id, event]);
}
