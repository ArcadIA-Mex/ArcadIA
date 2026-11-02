import { http, HttpResponse } from 'msw';
import { api, isResponse, requireRole, userFromRequest } from './util';
import { MAX_USAGE_BATCH, USAGE_FEATURES, validUsageEvent, serverUsageEvent, type FeatureUsageReport, type UsageAction, type UsageFeature, type UsageOrigin } from '../../../../shared/featureUsage';
type Event = { school: string; id: string; feature: UsageFeature; action: UsageAction; origin: UsageOrigin; time: number };
let events: Event[] = [];
export function resetFeatureUsage() { events = []; }
function purge() { events = events.filter(event => event.time > Date.now() - 30 * 86400_000).slice(-5000); }
function save(event: Event) {
  purge();
  if (!events.some(row => row.school === event.school && row.id === event.id)) { events.push(event); return 1; }
  return 0;
}
/** Mirrors successful server actions in demo mode without retaining request bodies. */
export async function captureMockUsage(request: Request, response: Response) {
  const user = userFromRequest(request);
  if (user?.role !== 'docente' || !response.ok) return;
  const event = serverUsageEvent(request.method, new URL(request.url).pathname);
  if (!event) return;
  if (event.condition) {
    const body = await response.clone().json() as Record<string, unknown>;
    if (event.condition === 'released' ? body.released !== true : !(Number(body[event.condition]) > 0)) return;
  }
  save({ school: user.schoolId, id: crypto.randomUUID(), feature: event.feature, action: event.action, origin: 'server', time: Date.now() });
}
export const featureUsageHandlers = [
  http.post(api('/usage/events'), async ({ request }) => {
    const user = requireRole(request, 'docente'); if (isResponse(user)) return user;
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 16384) return new HttpResponse(null, { status: 413 });
    let body; try { body = JSON.parse(text); } catch { return new HttpResponse(null, { status: 400 }); }
    if (!body || typeof body !== 'object' || Object.keys(body).length !== 1 || !Array.isArray(body.events) || !body.events.length || body.events.length > MAX_USAGE_BATCH || !body.events.every(validUsageEvent)) return new HttpResponse(null, { status: 400 });
    let accepted = 0;
    for (const event of body.events) accepted += save({ school: user.schoolId, ...event, origin: 'ui', time: Date.now() });
    return HttpResponse.json({ accepted });
  }),
  http.get(api('/admin/feature-usage'), ({ request }) => {
    const user = requireRole(request, 'admin'); if (isResponse(user)) return user;
    const query = new URL(request.url).searchParams;
    const days = Number(query.get('days') ?? 7); const feature = query.get('feature');
    if ([...query.keys()].some(key => !['days', 'feature'].includes(key)) || !Number.isInteger(days) || days < 1 || days > 30 || feature !== null && !USAGE_FEATURES.includes(feature as UsageFeature)) return new HttpResponse(null, { status: 400 });
    purge();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const from = new Date(`${today}T00:00:00-06:00`).getTime() - (days - 1) * 86400_000;
    const summary = new Map<string, FeatureUsageReport['summary'][number]>();
    const daily = new Map<string, FeatureUsageReport['daily'][number]>();
    for (const event of events.filter(row => row.school === user.schoolId && row.time >= from && (!feature || row.feature === feature))) {
      const key = `${event.feature}:${event.action}:${event.origin}`;
      const total = summary.get(key) ?? { feature: event.feature, action: event.action, origin: event.origin, count: 0 }; total.count++; summary.set(key, total);
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(event.time));
      const dayKey = `${day}:${event.origin}`; const count = daily.get(dayKey) ?? { day, origin: event.origin, count: 0 }; count.count++; daily.set(dayKey, count);
    }
    return HttpResponse.json({ days, retentionDays: 30, timezone: 'America/Mexico_City', summary: [...summary.values()], daily: [...daily.values()].sort((a, b) => a.day.localeCompare(b.day)) });
  }),
];
