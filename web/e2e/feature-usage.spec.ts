import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { login, logout, navTo, seriousViolations } from './support';
for (const width of [1440, 375]) test(`school usage dashboard at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page, 'docente');
  const usage = page.waitForResponse(response => response.url().endsWith('/api/usage/events') && response.status() === 200);
  await page.goto('/docente/tendencias');
  await usage;
  await logout(page);
  await login(page, 'admin', { navigate: false });
  await navTo(page, 'Uso docente');
  await expect(page.getByRole('heading', { name: 'Uso de funciones docentes', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Por función y acción', exact: true })).toBeVisible();
  await expect(page.getByText('Vista · Navegador', { exact: true })).toBeVisible();
  await page.getByLabel('Origen', { exact: true }).selectOption('server');
  await expect(page.getByText('No hay eventos registrados para estos filtros', { exact: true })).toBeVisible();
  await page.getByLabel('Origen', { exact: true }).selectOption('');
  await expect(page.getByText('Vista · Navegador', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(seriousViolations(a11y.violations)).toEqual([]);
  await page.getByRole('button', { name: 'Actualizar', exact: true }).focus();
  await expect(page.getByRole('button', { name: 'Actualizar', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Vista · Navegador', { exact: true })).toBeVisible();
  // The docs screenshots are only rewritten on request, so a normal run leaves the tree clean.
  if (process.env.UPDATE_DOC_SCREENSHOTS) await page.screenshot({ path: `../docs/screenshots/teacher-usage-${width}.png`, fullPage: true });
});
