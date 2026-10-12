import type { ConsentStatus, FeatureKey, SchoolFeatures } from '@/api/proposed';
import { DEFAULT_FEATURES, FEATURE_KEYS } from '@/api/proposed';
import { PRIVACY_NOTICE_VERSION } from '@/features/privacy/version';
import { DEMO_MODE } from '@/lib/env';

/** Mock state for the pilot v1 endpoints (flags, interest, privacy notice, consent). */
const now = Math.floor(Date.now() / 1000);
const day = 86_400;

export interface MockConsent {
  status: ConsentStatus;
  guardian_name: string | null;
  updated_at: number | null;
}

function seed() {
  return {
    // The demo school has every feature; pilot schools get the defaults.
    features: (DEMO_MODE ? Object.fromEntries(FEATURE_KEYS.map((k) => [k, 'on'])) : { ...DEFAULT_FEATURES }) as SchoolFeatures,
    interest: [] as Array<{ user_id: string; feature: FeatureKey; at: number }>,
    /** Valeria already acknowledged the current notice; the new demo student has not. */
    privacyAcks: { 'u-stu-1': { version: PRIVACY_NOTICE_VERSION, at: now - 30 * day } } as Record<string, { version: string; at: number }>,
    consent: {
      'u-stu-1': { status: 'granted', guardian_name: 'Laura Ramírez Soto', updated_at: now - 45 * day },
      's-2': { status: 'granted', guardian_name: 'José Martínez Cruz', updated_at: now - 44 * day },
      's-4': { status: 'revoked', guardian_name: 'Elena Castillo Vega', updated_at: now - 5 * day },
    } as Record<string, MockConsent>,
  };
}

export let pilot = seed();

export function resetPilot() {
  pilot = seed();
}

export function consentFor(studentId: string): MockConsent {
  return pilot.consent[studentId] ?? { status: 'pending', guardian_name: null, updated_at: null };
}
