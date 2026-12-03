import { expect, type Page } from '@playwright/test';
import { CLICK_THROTTLE_MS } from '../src/ui/useThrottledCallback';

/**
 * Playwright clicks far faster than a person, and the app ignores a repeat click on the
 * same button within 300 ms. Call this right before clicking the same button again on
 * purpose (a retry after fixing a field, the next card's reveal) to stand for that pause.
 */
export async function passClickThrottle(page: Page) {
  await page.waitForTimeout(CLICK_THROTTLE_MS + 50);
}

/** Demo accounts served by the MSW mocks (src/mocks/data.ts). Not real credentials. */
export const DEMO = {
  estudiante: { email: 'estudiante@demo.mx', name: 'Valeria', home: '/estudiante' },
  docente: { email: 'docente@demo.mx', name: 'Guadalupe', home: '/docente' },
  admin: { email: 'admin@demo.mx', name: 'Ricardo', home: '/admin' },
  /** A second student, used by the privacy notice test (login() leaves the notice open for them). */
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
  await expect(accountMenu(page)).toContainText(DEMO[role].name);
  // Students see the privacy summary once per browser session; close it so the test can use the page.
  if (role === 'estudiante') {
    await page.getByRole('dialog', { name: 'Antes de empezar' }).getByRole('button', { name: 'Entendido' }).click({ timeout: 3000 }).catch(() => undefined);
  }
}

/** The header's account disclosure (name, role and the settings/sign-out menu). */
export function accountMenu(page: Page) {
  return page.locator('header details summary', { hasText: 'Opciones de cuenta' });
}

/** Logs out through the header account menu and waits for the login form. */
export async function logout(page: Page) {
  await accountMenu(page).click();
  await page.locator('header details').getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByTestId('login-email')).toBeVisible();
}

/** Client-side navigation through the app's own nav (keeps the mock data). */
export async function navTo(page: Page, label: string) {
  await page.getByRole('navigation').getByRole('link', { name: label, exact: true }).first().click();
}

/**
 * The Figma brand green (#1cab7c) is used exactly as designed on buttons and links, at 2.9:1
 * against white. That pairing is a product decision; every other contrast failure still counts.
 */
const BRAND_GREEN = '#1cab7c';
function isBrandGreen(data: unknown) {
  const d = data as { fgColor?: string; bgColor?: string } | undefined;
  return d?.fgColor?.toLowerCase() === BRAND_GREEN || d?.bgColor?.toLowerCase() === BRAND_GREEN;
}

/** Serious and critical axe violations, minus the brand-green contrast exception. */
export function seriousViolations<V extends { id: string; impact?: string | null; nodes: Array<{ any: Array<{ data?: unknown }> }> }>(violations: V[]): V[] {
  return violations
    .map((v) => (v.id === 'color-contrast' ? { ...v, nodes: v.nodes.filter((n) => !isBrandGreen(n.any[0]?.data)) } : v))
    .filter((v) => v.nodes.length > 0 && (v.impact === 'serious' || v.impact === 'critical'));
}
