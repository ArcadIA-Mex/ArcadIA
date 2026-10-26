import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { login, seriousViolations } from './support';

/**
 * #42: automated WCAG 2.1 AA checks (axe) and a no-horizontal-scroll check on the main
 * screens, at 1440px (desktop project) and 375px (mobile project). Axe catches roughly a
 * third of accessibility issues; keyboard and screen reader passes are still manual.
 *
 * Screens behind a 'soon' flag for pilot schools render the Próximamente page instead, so
 * one of them (/docente/tendencias) stands in for all of them.
 */
const PAGES: Record<'public' | 'estudiante' | 'docente' | 'admin', string[]> = {
  public: ['/', '/secundaria', '/precios', '/contacto', '/privacidad', '/ingresar', '/registro'],
  estudiante: ['/estudiante', '/estudiante/agentes', '/estudiante/agentes/explica', '/estudiante/explorar', '/estudiante/materias/Saberes%20y%20pensamiento%20cient%C3%ADfico', '/estudiante/explorar/libro/Saberes%20y%20pensamiento%20cient%C3%ADfico.%20Segundo%20grado', '/estudiante/explorar/libro/Saberes%20y%20pensamiento%20cient%C3%ADfico.%20Segundo%20grado/unidad/c-1-u1?nombre=Ecuaciones%20lineales&materia=Saberes%20y%20pensamiento%20cient%C3%ADfico', '/estudiante/trabajo', '/estudiante/trabajo/tarea/a-1', '/estudiante/perfil'],
  docente: ['/docente', '/docente/tareas', '/docente/tareas/nueva', '/docente/tareas/a-1', '/docente/quizzes/nuevo', '/docente/clases', '/docente/tendencias', '/docente/cuenta'],
  admin: ['/admin', '/admin/usuarios', '/admin/clases', '/admin/limites', '/admin/analitica', '/admin/libros', '/admin/consentimiento'],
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

test('a Próximamente page passes axe', async ({ page }) => {
  await login(page, 'docente');
  // Tendencias is a working screen now, so check one that is still behind its feature flag.
  await check(page, '/docente/presentaciones');
  await expect(page.getByRole('button', { name: 'Me interesa' })).toBeVisible();
});

test('users page with the CSV import preview open passes axe', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/admin/usuarios');
  await page.getByRole('button', { name: 'Importar CSV' }).click();
  const dialog = page.getByRole('dialog', { name: 'Importar usuarios desde CSV' });
  await audit(page, '/admin/usuarios (import dialog)');
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'lista.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('nombre,apellido,email,rol,grado,grupo\nLucía,Mora,lucia@escuela.mx,estudiante,2° de secundaria,A\n,Paz,paz@escuela,estudiante,9,B\n'),
  });
  await expect(dialog.getByRole('table', { name: 'Vista previa de la importación' })).toBeVisible();
  await expect(dialog.getByText('Revisando correos con el servidor…')).toHaveCount(0);
  await audit(page, '/admin/usuarios (import preview)');
});

test('the student privacy notice passes axe', async ({ page }) => {
  await login(page, 'nuevo');
  await expect(page.getByRole('dialog', { name: 'Antes de empezar' })).toBeVisible();
  await audit(page, '/estudiante (privacy notice)');
});
