import { chromium, type FullConfig } from '@playwright/test';
import { existsSync, statSync } from 'fs';
import { loginAsTeacher, loginAsStudent } from './helpers/auth';

/** Reuse a saved session if it's less than 20 minutes old, instead of
 * burning another slot of the backend's 10-attempts/15min login limit on
 * every single test run during iteration. */
function isFresh(path: string): boolean {
  if (!existsSync(path)) return false;
  return Date.now() - statSync(path).mtimeMs < 20 * 60 * 1000;
}

/**
 * Logs in once per role and saves storage state, so individual spec files
 * reuse the session instead of hitting POST /api/auth/login repeatedly.
 * The backend rate-limits login to 10 attempts / 15min per IP — with 8 spec
 * files (plus TASK-07's second student session) run back to back, repeated
 * per-test logins burn through that budget fast and start failing with a
 * generic "verifica tus datos" error that has nothing to do with the actual
 * credentials.
 */
export default async function globalSetup(config: FullConfig) {
  if (isFresh('auth/teacher.json') && isFresh('auth/student.json')) {
    console.log('[global-setup] reusing saved sessions (< 20min old)');
    return;
  }

  const baseURL = config.projects[0]?.use?.baseURL ?? 'http://localhost:3002';
  const browser = await chromium.launch();

  const teacherPage = await (await browser.newContext({ baseURL })).newPage();
  await loginAsTeacher(teacherPage);
  await teacherPage.context().storageState({ path: 'auth/teacher.json' });

  const studentPage = await (await browser.newContext({ baseURL })).newPage();
  await loginAsStudent(studentPage);
  await studentPage.context().storageState({ path: 'auth/student.json' });

  await browser.close();
}
