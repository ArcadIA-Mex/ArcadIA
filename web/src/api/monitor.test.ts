import { beforeEach, expect, it, vi } from 'vitest';
import { teacher } from './endpoints';
import { get } from './client';
vi.mock('./client', () => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
it.each([[], null, {}, { items: [] }, { items: [], nextCursor: 42 }])('rejects incompatible monitor responses: %j', async response => {
  vi.mocked(get).mockResolvedValue(response);
  await expect(teacher.monitorPage({ limit: 10 })).rejects.toMatchObject({ body: { errorCode: 'monitor_response_invalid' } });
});
it('preserves paginated monitor responses', async () => {
  const response = { items: [], nextCursor: null };
  vi.mocked(get).mockResolvedValue(response);
  await expect(teacher.monitorPage({ limit: 10 })).resolves.toEqual(response);
  expect(get).toHaveBeenCalledWith(expect.stringContaining('paged=true'));
});
