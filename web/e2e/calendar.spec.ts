import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { login, navTo, seriousViolations } from './support';

for (const width of [1440, 375]) {
  test(`teacher calendar filters, source links and keyboard navigation at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page, 'docente');
    await navTo(page, 'Calendario');
    await expect(page.getByRole('heading', { level: 1, name: 'Calendario y pendientes' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    const reviews = page.getByRole('complementary', { name: 'Por revisar' });
    await expect(reviews.getByRole('link', { name: /Ecuaciones lineales/ })).toHaveAttribute('href', '/docente/tareas/a-1');
    await expect(reviews.getByText('Entregas pendientes: 3', { exact: true })).toHaveCount(2);
    const dueDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now() + 3 * 86400_000);
    await page.getByLabel('Semana de la fecha').fill(dueDay);
    const agenda = page.locator('section[aria-labelledby="calendar-week-title"]');
    await expect(agenda.getByRole('link', { name: /Fecha de entrega.*Ecuaciones lineales/ })).toHaveAttribute('href', '/docente/tareas/a-1');
    const classes = page.getByLabel('Clase', { exact: true });
    await classes.selectOption(JSON.stringify([8, 'A', 'Saberes y pensamiento científico']));
    await expect(reviews.getByText('No tienes entregas por revisar')).toBeVisible();
    await expect(agenda.getByRole('link', { name: /Ecuaciones lineales/ })).toHaveCount(0);
    await classes.selectOption('');
    await expect(reviews.getByRole('link', { name: /Ecuaciones lineales/ })).toBeVisible();
    const next = page.getByRole('button', { name: 'Semana siguiente' });
    await next.focus(); await page.keyboard.press('Enter');
    await expect(agenda.getByRole('link', { name: /Fecha de entrega.*Ecuaciones lineales/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Semana anterior' }).click();
    await expect(agenda.getByRole('link', { name: /Fecha de entrega.*Ecuaciones lineales/ })).toBeVisible();
    const jump = page.getByRole('link', { name: 'Ver pendientes', exact: true });
    await jump.focus(); await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Por revisar', exact: true })).toBeFocused();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(seriousViolations(results.violations)).toEqual([]);
    const clipped = await page.locator('main').evaluate(main => [...main.querySelectorAll('h1,h2,h3,a,button,input,select')].filter(element => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && (box.left < -1 || box.right > innerWidth + 1);
    }).map(element => element.textContent));
    expect(clipped).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`calendar-${width}.png`), fullPage: true });
  });
}
