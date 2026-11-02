import { useEffect, useMemo } from 'react';
import { useAuth } from '@/auth';
import { trackUsage } from '@/lib/featureUsage';
import type { UsageFeature } from '../../../../shared/featureUsage';
export function useFeatureView(feature: UsageFeature, scope = '') {
  const { user } = useAuth();
  const event = useMemo(() => {
    if (!user?.id || !user?.schoolId) return null;
    try { return { id: crypto.randomUUID(), feature, scope }; } catch { return null; }
  }, [feature, scope, user?.id, user?.schoolId]);
  useEffect(() => {
    if (user?.role === 'docente' && event) void trackUsage(event.feature, 'view', event.id);
  }, [user?.role, user?.id, event]);
}
