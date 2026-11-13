import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { login, seriousViolations } from './support';

/**
 * #42: automated WCAG 2.1 AA checks (axe) and a no-horizontal-scroll check on the main
 * screens, at 1440px (desktop project) and 375px (mobile project). Axe catches roughly a
 * third of accessibility issues; keyboard and screen reader passes are still manual.
 */
const PAGES: Record<'public' | 'estudiante' | 'docente' | 'admin', string[]> = {
  public: ['/', '/secundaria', '/precios', '/contacto', '/privacidad', '/ingresar', '/registro'],
  estudiante: ['/estudiante', '/estudiante/agentes', '/estudiante/agentes/explica', '/estudiante/explorar', '/estudiante/materias/Saberes%20y%20pensamiento%20cient%C3%ADfico', '/estudiante/explorar/libro/Saberes%20y%20pensamiento%20cient%C3%ADfico.%20Segundo%20grado', '/estudiante/explorar/libro/Saberes%20y%20pensamiento%20cient%C3%ADfico.%20Segundo%20grado/unidad/c-1-u1?nombre=Ecuaciones%20lineales&materia=Saberes%20y%20pensamiento%20cient%C3%ADfico', '/estudiante/trabajo', '/estudiante/trabajo/tarea/a-1', '/estudiante/materias/Saberes%20y%20pensamiento%20cient%C3%ADfico/seccion/c-1-u1s1', '/estudiante/agentes?work=a-1', '/estudiante/estudio', '/estudiante/estudio/st-1', '/estudiante/estudio/st-2', '/estudiante/estudio/st-3', '/estudiante/perfil'],
  docente: ['/docente', '/docente/ia', '/docente/tareas', '/docente/tareas/nueva', '/docente/tareas/a-1', '/docente/quizzes/nuevo', '/docente/clases', '/docente/tendencias', '/docente/cuenta', '/docente/lecciones', '/docente/lecciones/l-1'],
  admin: ['/admin', '/admin/usuarios', '/admin/clases', '/admin/limites', '/admin/analitica'],
};

async function audit(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = seriousViolations(results.violations);
  const report = serious
    .map((v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.slice(0, 4).map((n) => `  ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).join('\n')}`)
    .join('\n');
  expect.soft(serious.length, `${label}\n${report}`).toBe(0);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect.soft(overflow, `${label} scrolls horizontally by ${overflow}px`).toBeLessThanOrEqual(1);
}

async function check(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  // Skeletons gone: the page's data has rendered.
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await audit(page, path);
}

for (const [area, paths] of Object.entries(PAGES) as [keyof typeof PAGES, string[]][]) {
  test(`${area} pages pass axe and fit the viewport`, async ({ page }) => {
    if (area !== 'public') await login(page, area);
    for (const path of paths) {
      await test.step(path, () => check(page, path));
    }
  });
}

test('the student privacy notice passes axe', async ({ page }) => {
  await login(page, 'nuevo');
  await expect(page.getByRole('dialog', { name: 'Antes de empezar' })).toBeVisible();
  await audit(page, '/estudiante (privacy notice)');
});
