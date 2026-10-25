import { expect, test } from '@playwright/test';
import { login, navTo } from './support';

/** Pilot v1: feature flags, roster import, admin password reset, privacy notice. */

test('a Próximamente resource opens the Próximamente page and records interest', async ({ page }) => {
  await login(page, 'docente');
  await navTo(page, 'Recursos');
  await page.getByRole('link', { name: /^Presentaciones/ }).click();
  await expect(page).toHaveURL(/\/docente\/presentaciones$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Presentaciones' })).toBeVisible();
  await expect(page.getByText('Próximamente', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Me interesa' }).click();
  await expect(page.getByText('Gracias, te avisaremos cuando esté lista.')).toBeVisible();
});

test('roster import dry run shows per-row errors before anything is created', async ({ page }) => {
  await login(page, 'admin');
  await navTo(page, 'Usuarios');
  await page.getByRole('button', { name: 'Importar CSV' }).click();
  const dialog = page.getByRole('dialog', { name: 'Importar usuarios desde CSV' });
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'lista.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      [
        'nombre,apellido,email,rol,grado,grupo',
        'Lucía,Mora,lucia.mora@escuela.mx,estudiante,2° de secundaria,A',
        'Diego,Martínez,diego.martinez@demo.mx,estudiante,2° de secundaria,B',
        ',Paz,paz@escuela,estudiante,9,B',
      ].join('\n'),
    ),
  });
  const table = dialog.getByRole('table', { name: 'Vista previa de la importación' });
  await expect(table.getByText('Falta nombre')).toBeVisible();
  await expect(table.getByText('Correo inválido')).toBeVisible();
  await expect(table.getByText('Ya existe una cuenta con este correo')).toBeVisible();
  await expect(dialog.getByText('3 filas · 1 listas · 2 con errores')).toBeVisible();
  await dialog.getByRole('button', { name: 'Importar 1 cuentas' }).click();
  await expect(dialog.getByText('Se crearon 1 cuentas.')).toBeVisible();
});

test('an admin resets a password', async ({ page }) => {
  await login(page, 'admin');
  await navTo(page, 'Usuarios');
  await page.getByRole('button', { name: 'Restablecer contraseña de Ana Sofía Beltrán' }).click();
  const dialog = page.getByRole('dialog', { name: 'Restablecer contraseña de Ana Sofía Beltrán' });
  await dialog.getByRole('button', { name: 'Generar una' }).click();
  await dialog.getByRole('button', { name: 'Restablecer' }).click();
  await expect(page.getByText('Contraseña restablecida. Entrégasela a Ana Sofía en persona.')).toBeVisible();
});

test('a new student sees the privacy notice once', async ({ page }) => {
  await login(page, 'nuevo');
  const notice = page.getByRole('dialog', { name: 'Antes de empezar' });
  await expect(notice).toBeVisible();
  await expect(notice.getByRole('link', { name: 'Lee el aviso de privacidad completo' })).toHaveAttribute('href', '/privacidad');
  await notice.getByRole('button', { name: 'Entendido' }).click();
  await expect(notice).toBeHidden();
  await navTo(page, 'Trabajo');
  await expect(page.getByRole('dialog', { name: 'Antes de empezar' })).toBeHidden();
});
