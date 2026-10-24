import { expect, test } from '@playwright/test';
import { DEMO, DEMO_PASSWORD, login, logout } from './support';

for (const role of ['estudiante', 'docente', 'admin'] as const) {
  test(`${role} logs in, lands on their home, and logs out`, async ({ page }) => {
    await login(page, role);
    await expect(page).toHaveURL(new RegExp(`${DEMO[role].home}$`));
    await logout(page);
    await expect(page).toHaveURL(/\/ingresar/);
  });
}

test('wrong password shows the server error and stays on login', async ({ page }) => {
  await page.goto('/ingresar');
  await page.getByTestId('login-email').fill(DEMO.docente.email);
  await page.getByTestId('login-password').fill('incorrecta');
  await page.getByTestId('login-submit').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/ingresar/);
});

test('a deep link survives login and a hard refresh', async ({ page }) => {
  await page.goto('/docente/tareas');
  await expect(page).toHaveURL(/\/ingresar\?next=%2Fdocente%2Ftareas/);
  await page.getByTestId('login-email').fill(DEMO.docente.email);
  await page.getByTestId('login-password').fill(DEMO_PASSWORD);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/docente\/tareas$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible();
});

test.describe('unauthorized access', () => {
  test('a student cannot open teacher or admin pages', async ({ page }) => {
    await login(page, 'estudiante');
    for (const path of ['/docente', '/docente/tareas/a-1', '/admin/usuarios']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/estudiante$/);
    }
  });

  test('a teacher cannot open admin pages', async ({ page }) => {
    await login(page, 'docente');
    await page.goto('/admin/limites');
    await expect(page).toHaveURL(/\/docente$/);
  });

  test('logged-out visitors are sent to login', async ({ page }) => {
    await page.goto('/estudiante/trabajo');
    await expect(page.getByTestId('login-email')).toBeVisible();
  });
});
