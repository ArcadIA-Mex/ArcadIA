import type { Page } from '@playwright/test';

// Real accounts in the real database — never hardcode credentials here, this
// file is committed. Copy .env.example to .env and fill these in locally.
function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set — copy e2e/.env.example to e2e/.env and fill it in.`);
  return v;
}

export const TEACHER = {
  get email() { return requireEnv('E2E_TEACHER_EMAIL'); },
  get password() { return requireEnv('E2E_TEACHER_PASSWORD'); },
};
// Throwaway account, grade 7 / group A (same class as the Saberes y
// Pensamiento Científico content used throughout this suite). Created for
// TASK-07 — safe to delete from the database when no longer needed.
export const STUDENT = {
  get email() { return requireEnv('E2E_STUDENT_EMAIL'); },
  get password() { return requireEnv('E2E_STUDENT_PASSWORD'); },
};

/**
 * Every login goes through the marketing welcome screen → level pick → the
 * shared email/password form. Direct page.goto('/login') does not work: a
 * full page load re-evaluates the router before AsyncStorage's auth check
 * resolves and it bounces to /welcome (this itself may be worth flagging —
 * see the README). So every navigation in this suite is a UI click, not a
 * URL, matching what a real user does.
 */
async function loginAs(page: Page, email: string, password: string) {
  await page.goto('/');
  await page.getByTestId('select-secundaria').click();
  await page.getByText('Ya tengo cuenta').last().click();
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
  await page.waitForURL(/\/home/, { timeout: 15_000 });
}

export async function loginAsTeacher(page: Page) {
  await loginAs(page, TEACHER.email, TEACHER.password);
}

export async function loginAsStudent(page: Page) {
  await loginAs(page, STUDENT.email, STUDENT.password);
}
