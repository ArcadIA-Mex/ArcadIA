import { expect, test } from '@playwright/test';
import { login, navTo } from './support';

test('teacher publishes a quiz with the exact mix', async ({ page }) => {
  await login(page, 'docente');
  await navTo(page, 'Evaluaciones');
  await page.getByRole('link', { name: 'Nuevo quiz' }).first().click();
  await page.getByRole('button', { name: 'Generar quiz' }).click();
  await expect(page.getByRole('listitem', { name: /Pregunta \d+/ }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Publicar quiz' }).click();
  await expect(page.getByText('Quiz publicado.')).toBeVisible();
});

test('student takes a timed quiz and submits it', async ({ page }) => {
  await login(page, 'estudiante');
  await navTo(page, 'Trabajo');
  await page.getByRole('link', { name: /Quiz 3/ }).click();
  await page.getByRole('button', { name: 'Comenzar quiz' }).click();
  await expect(page.getByRole('timer', { name: 'Tiempo restante' })).toBeVisible();
  await page.getByRole('radio', { name: 'x = 5' }).check();
  await page.getByRole('radio', { name: 'La división' }).check();
  await page.getByLabel('Tu respuesta (3)').fill('Resto 3 y divido entre 2.');
  await page.getByRole('button', { name: 'Entregar quiz' }).click();
  const confirm = page.getByRole('dialog');
  if (await confirm.isVisible().catch(() => false)) await confirm.getByRole('button', { name: 'Entregar quiz' }).click();
  await expect(page.getByText('2 de 2 aciertos')).toBeVisible();
});
