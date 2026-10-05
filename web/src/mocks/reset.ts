import { resetDb } from './db';
import { fileStore, jobStore } from './handlers/files';

/** Restore every mock store to its seed state (tests call this between cases). */
export function resetMocks() {
  resetDb();
  fileStore.clear();
  jobStore.clear();
}
