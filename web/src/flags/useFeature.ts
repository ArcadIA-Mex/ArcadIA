import { useQuery } from '@tanstack/react-query';
import type { FeatureKey, FeatureState, SchoolFeatures } from '@/api/proposed';
import { DEFAULT_FEATURES, features } from '@/api/proposed';
import { useAuth } from '@/auth';
import { MVP_MODE } from '@/lib/env';

const FEATURES_QUERY = ['school', 'features'] as const;

/**
 * The school's feature flags. They change rarely (an ArcadIA admin flips them per school),
 * so they are cached for the session. Logging out clears the cache, so a user from another
 * school never sees these.
 */
export function useFeatures() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: FEATURES_QUERY,
    queryFn: async (): Promise<SchoolFeatures> => ({ ...DEFAULT_FEATURES, ...(await features.get()) }),
    enabled: !!user && !MVP_MODE,
    staleTime: 30 * 60_000,
    gcTime: Infinity,
    retry: 1,
  });
  return {
    /** Server flags once loaded; the pilot defaults while loading or if the call failed. */
    flags: query.data ?? DEFAULT_FEATURES,
    /** False only while the first request is in flight. */
    ready: MVP_MODE || !query.isPending || !user,
  };
}

export function useFeature(key: FeatureKey): { state: FeatureState; ready: boolean } {
  const { flags, ready } = useFeatures();
  return { state: flags[key], ready };
}
