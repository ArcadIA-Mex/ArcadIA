import { API_URL } from './env';
import { tokenStore } from '@/api/tokenStore';
import { validUsagePair, type UsageFeature, type UIUsageAction } from '../../../shared/featureUsage';
let inFlight = 0;
/** Best effort, no storage/queue, no shared 401 handler or error telemetry. */
export async function trackUsage(feature: UsageFeature, action: UIUsageAction, id?: string): Promise<void> {
  let admitted = false;
  try {
    const token = tokenStore.get();
    if (!token || inFlight >= 8 || navigator.onLine === false || !validUsagePair('ui', feature, action)) return;
    inFlight++; admitted = true;
    const body = JSON.stringify({ events: [{ id: id ?? crypto.randomUUID(), feature, action }] });
    for (let attempt = 0; attempt < 2; attempt++) {
      if (tokenStore.get() !== token) return;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1200);
      try {
        const response = await fetch(`${API_URL}/api/usage/events`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body, signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
        await response.body?.cancel().catch(() => undefined);
        if (response.status < 500) return;
      } catch { /* Retry at most once, with the same ID and captured identity. */ }
      finally { clearTimeout(timer); }
    }
  } catch { /* Tracking cannot break the primary action, even without browser crypto/storage. */ }
  finally { if (admitted) inFlight--; }
}
export function withUsageAttempt<T>(feature: UsageFeature, run: () => Promise<T>): Promise<T> {
  void trackUsage(feature, 'attempt');
  return run();
}
