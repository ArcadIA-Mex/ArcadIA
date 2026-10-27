import { expect, test } from '@playwright/test';
import { login, navTo } from './support';

/** Account flows: an admin resets a password, and a student sees the privacy notice once per session. */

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
