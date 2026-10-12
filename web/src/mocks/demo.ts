import { storage } from '@/lib/storage';
import { db } from './db';
import { pilot } from './pilot';
import { resetMocks } from './reset';

const KEY = 'arcadia.demo.v1';

/**
 * Demo mode keeps the mock data in the browser, so a reload in the middle of a presentation
 * does not lose a generated deck or a released grade. Uploaded file contents and running jobs
 * are not kept; anything still processing is shown as ready after a reload.
 */
export function restoreDemoState() {
  const saved = storage.getJson<{ db: typeof db; pilot: typeof pilot }>(KEY);
  if (!saved) return;
  Object.assign(db, saved.db);
  Object.assign(pilot, saved.pilot);
  for (const m of db.materials) if (m.status === 'processing') m.status = 'ready';
}

export function saveDemoState() {
  storage.set(KEY, JSON.stringify({ db, pilot }));
}

/** Back to the seed data. The caller reloads the page so no screen shows stale data. */
export function resetDemoState() {
  storage.remove(KEY);
  resetMocks();
}
