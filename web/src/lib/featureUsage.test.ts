import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tokenStore } from '@/api/tokenStore';
import { trackUsage, withUsageAttempt } from './featureUsage';
beforeEach(() => { tokenStore.set('teacher-token'); });
afterEach(() => { vi.unstubAllGlobals(); tokenStore.clear(); });
describe('content-free best-effort usage client', () => {
  it('sends only catalog fields and deduplicates retries with the same ID', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(new Response('{}'));
    vi.stubGlobal('fetch', fetcher);
    await trackUsage('trends', 'view');
    expect(fetcher).toHaveBeenCalledTimes(2);
    const first = fetcher.mock.calls[0]![1]; const second = fetcher.mock.calls[1]![1];
    expect(first.body).toBe(second.body);
    const body = JSON.parse(first.body);
    expect(Object.keys(body)).toEqual(['events']);
    expect(Object.keys(body.events[0]).sort()).toEqual(['action', 'feature', 'id']);
    expect(body.events[0]).toMatchObject({ feature: 'trends', action: 'view' });
    expect(first).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
  });
  it.each([401, 403, 429])('does not retry or log out after %s', async status => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status })); vi.stubGlobal('fetch', fetcher);
    await trackUsage('trends', 'view');
    expect(fetcher).toHaveBeenCalledTimes(1); expect(tokenStore.get()).toBe('teacher-token');
  });
  it('stops retries when the account changes', async () => {
    const fetcher = vi.fn().mockImplementation(async () => { tokenStore.set('other-token'); return new Response(null, { status: 503 }); }); vi.stubGlobal('fetch', fetcher);
    await trackUsage('trends', 'view'); expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('keeps primary actions independent of tracking failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(withUsageAttempt('assessment_creation', async () => 'created')).resolves.toBe('created');
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  it('skips unauthenticated and offline requests without queuing', async () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher); tokenStore.clear();
    await trackUsage('trends', 'view'); tokenStore.set('teacher-token');
    vi.stubGlobal('navigator', { onLine: false }); await trackUsage('trends', 'view');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('bounds simultaneous requests and drops excess events', async () => {
    let release!: () => void; const waiting = new Promise<void>(resolve => { release = resolve; });
    const fetcher = vi.fn().mockImplementation(async () => { await waiting; return new Response('{}'); }); vi.stubGlobal('fetch', fetcher);
    const pending = Array.from({ length: 12 }, () => trackUsage('trends', 'view'));
    expect(fetcher).toHaveBeenCalledTimes(8); release(); await Promise.all(pending); expect(fetcher).toHaveBeenCalledTimes(8);
  });
});
