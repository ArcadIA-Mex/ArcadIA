import { expect, test } from '@playwright/test';
import { login, navTo } from './support';

test('teacher generates and publishes a quiz', async ({ page }) => {
  await login(page, 'docente');
  await navTo(page, 'Recursos');
  await page.getByRole('link', { name: /^Cuestionarios/ }).click();
  await page.getByRole('link', { name: 'Nuevo cuestionario' }).click();
  await page.getByLabel('Tema').fill('Ecuaciones lineales');
  await page.getByRole('button', { name: 'Generar cuestionario' }).click();
  await expect(page.getByLabel('Pregunta 1', { exact: true })).not.toHaveValue('');
  await page.getByRole('button', { name: 'Publicar cuestionario' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publicar cuestionario' }).click();
  await expect(page).toHaveURL(/\/docente\/quizzes\/[^/]+$/);
  await expect(page.getByRole('heading', { level: 1, name: /^Cuestionario \d+$/ })).toBeVisible();
});

test('student takes a quiz and submits it', async ({ page }) => {
  await login(page, 'estudiante');
  await navTo(page, 'Trabajo');
  await page.getByRole('link', { name: /Cuestionario 3/ }).first().click();
  await page.getByRole('radio', { name: 'x = 5' }).check();
  await page.getByRole('radio', { name: 'La división' }).check();
  await page.getByLabel('Tu respuesta (3)').fill('Resto 3 y divido entre 2.');
  await page.getByRole('button', { name: 'Entregar cuestionario' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Entregar cuestionario' }).click();
  await expect(page.getByText('2 de 2 aciertos')).toBeVisible();
});
