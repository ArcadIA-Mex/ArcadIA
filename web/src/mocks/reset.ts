import { resetDb } from './db';

/** Restore every mock store to its seed state (tests call this between cases). */
export function resetMocks() {
  resetDb();
}
