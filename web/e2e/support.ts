import { expect, type Page } from '@playwright/test';

/** Demo accounts served by the MSW mocks (src/mocks/data.ts). Not real credentials. */
export const DEMO = {
  estudiante: { email: 'estudiante@demo.mx', name: 'Valeria', home: '/estudiante' },
  docente: { email: 'docente@demo.mx', name: 'Guadalupe', home: '/docente' },
  admin: { email: 'admin@demo.mx', name: 'Ricardo', home: '/admin' },
  /** A student who has not acknowledged the privacy notice yet. */
  nuevo: { email: 'estudiante.nuevo@demo.mx', name: 'Mateo', home: '/estudiante' },
} as const;
export const DEMO_PASSWORD = 'arcadia123';
export type DemoRole = keyof typeof DEMO;

/**
 * Logs in through the form. With `navigate: false` it expects to already be on the login
 * page (after an in-app logout), which keeps the in-memory mock data from the steps before.
 */
export async function login(page: Page, role: DemoRole, { navigate = true } = {}) {
  if (navigate) await page.goto('/ingresar');
  await page.getByTestId('login-email').fill(DEMO[role].email);
  await page.getByTestId('login-password').fill(DEMO_PASSWORD);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(new RegExp(`${DEMO[role].home}(/|$)`));
  await expect(page.getByRole('button', { name: 'Menú de cuenta' })).toContainText(DEMO[role].name);
}

/** Logs out through the account menu and waits for the login form. */
export async function logout(page: Page) {
  await page.getByRole('button', { name: 'Menú de cuenta' }).click();
  await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByTestId('login-email')).toBeVisible();
}

/** Client-side navigation through the app's own nav (keeps the mock data). */
export async function navTo(page: Page, label: string) {
  await page.getByRole('navigation').getByRole('link', { name: label, exact: true }).first().click();
}
