import { storage } from '@/lib/storage';
import { db, submissionFiles } from './db';
import { resetMocks } from './reset';
import { continueIdsAfter } from './handlers/util';

const KEY = 'arcadia.demo.v1';

/**
 * Demo mode keeps the mock data in the browser, so a reload in the middle of a presentation
 * does not lose a published quiz or a released grade.
 */
export function restoreDemoState() {
  const saved = storage.getJson<{ db: typeof db }>(KEY);
  if (!saved) return;
  Object.assign(db, saved.db);
  continueIdsAfter(saved.db);
  for (const assignment of db.assignments) {
    for (const paper of assignment.papers ?? []) {
      if (paper.submissionId) submissionFiles.set(paper.submissionId,paper.file);
    }
  }
}

export function saveDemoState() {
  storage.set(KEY, JSON.stringify({ db }));
}

/** Back to the seed data. The caller reloads the page so no screen shows stale data. */
export function resetDemoState() {
  storage.remove(KEY);
  resetMocks();
}
