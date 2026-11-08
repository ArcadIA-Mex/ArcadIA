import { expect, test, type Page } from '@playwright/test';
import { login, type DemoRole } from '../e2e/support';

// Mock data is built relative to "now"; a fixed clock keeps dates and times the same on every run.
const NOW = new Date('2026-11-09T10:00:00-06:00');

const SCREENS: Array<{ name: string; role: DemoRole; path: string }> = [
  { name: 'docente-inicio', role: 'docente', path: '/docente' },
  { name: 'docente-asistente', role: 'docente', path: '/docente/ia' },
  { name: 'docente-clases', role: 'docente', path: '/docente/clases' },
  { name: 'docente-cuestionario-nuevo', role: 'docente', path: '/docente/quizzes/nuevo' },
  { name: 'docente-calificar-tarea', role: 'docente', path: '/docente/tareas/a-1?from=assessments' },
  { name: 'estudiante-inicio', role: 'estudiante', path: '/estudiante' },
  { name: 'estudiante-asistente', role: 'estudiante', path: '/estudiante/agentes' },
];

/** Client-side navigation keeps the logged-in mock session and data. */
async function open(page: Page, path: string) {
  await page.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }, path);
  await expect(page.locator('main h1, main [role="region"]').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  // No loading state left: busy regions, spinners or the placeholder shapes QueryState shows.
  await expect(page.locator('[aria-busy="true"], [role="status"][aria-label="Cargando"], [class*="skeleton" i]')).toHaveCount(0);
  // Images finish decoding before the screenshot.
  await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode().catch(() => undefined))));
  await waitForStableHeight(page);
  await page.evaluate(() => window.scrollTo(0, 0));
}

/** Waits until the page height stops changing, so follow-up requests have rendered too. */
async function waitForStableHeight(page: Page) {
  let last = -1;
  let stable = 0;
  for (let i = 0; i < 40 && stable < 3; i++) {
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    stable = height === last ? stable + 1 : 0;
    last = height;
    await page.waitForTimeout(250);
  }
}

for (const screen of SCREENS) {
  test(`${screen.name} matches its screenshot`, async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await login(page, screen.role);
    await open(page, screen.path);
    await expect(page).toHaveScreenshot(`${screen.name}.png`, { fullPage: true });
  });
}
