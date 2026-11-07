import { expect, test } from '@playwright/test';
import { login } from './support';

test('student creates a practice quiz in Mi estudio, opens it and plays it', async ({ page }) => {
  await login(page, 'estudiante');
  await page.getByRole('link', { name: 'Abrir Mi estudio' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mi estudio' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Plan para ecuaciones lineales/ })).toBeVisible();

  // Create: a practice quiz from one section of the book.
  await expect(page.getByRole('radio', { name: /Cuestionario de práctica/ })).toBeChecked();
  await page.getByLabel('Sección del libro').selectOption('c-1-u1s2');
  await page.getByRole('button', { name: 'Crear con IA' }).click();

  // Open: the new item's page.
  await expect(page).toHaveURL(/\/estudiante\/estudio\/st-\d+$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Problemas con ecuaciones' })).toBeVisible();
  await expect(page.getByText('5 preguntas')).toBeVisible();
  // The demo's open quiz asks this one; practice never repeats it.
  await expect(page.getByText('¿Cuál es el valor de x en x + 7 = 12?')).toHaveCount(0);

  // Play: four right, one wrong, then check.
  const answers = ['x = 7', 'La resta', 'x = 7', 'Una igualdad con una incógnita', 'x = 6'];
  for (const [index, answer] of answers.entries()) {
    await page.getByRole('group', { name: `Respuesta de la pregunta ${index + 1}` }).getByLabel(answer, { exact: true }).check();
  }
  await page.getByRole('button', { name: 'Revisar respuestas' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Obtuviste 4 de 5' })).toBeVisible();
  await expect(page.getByText('Respuesta correcta: x = 12')).toBeVisible();

  // The list keeps the last result.
  await page.getByRole('link', { name: 'Mi estudio' }).first().click();
  await expect(page.getByRole('link', { name: /Problemas con ecuaciones.*Último resultado: 4 de 5/ })).toBeVisible();
});

test('student flips flashcards and checks off a study plan task', async ({ page }) => {
  await login(page, 'estudiante');
  await page.getByRole('navigation').getByRole('link', { name: 'Mis materias', exact: true }).click();
  await page.getByRole('link', { name: 'Mi estudio' }).click();

  await page.getByRole('link', { name: /Despejar una incógnita.*Tarjetas de repaso/ }).click();
  await expect(page.getByText('Tarjeta 1 de 5')).toBeVisible();
  await expect(page.getByText('¿Qué es una incógnita?')).toBeVisible();
  for (const knew of [true, true, false, true, false]) {
    await page.getByRole('button', { name: 'Ver respuesta' }).click();
    await page.getByRole('button', { name: knew ? 'Me la sé' : 'Repasar otra vez' }).click();
  }
  await expect(page.getByRole('status').filter({ hasText: 'Te sabes 3 de 5.' })).toBeVisible();
  await expect(page.getByText('Resultado guardado')).toBeVisible();

  await page.getByRole('link', { name: 'Mi estudio' }).first().click();
  await page.getByRole('link', { name: /Plan para ecuaciones lineales/ }).click();
  await expect(page.getByText('2 de 6 tareas hechas')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Resuelve los problemas del libro con ecuaciones.' }).check();
  await expect(page.getByText('3 de 6 tareas hechas')).toBeVisible();
  await expect(page.getByRole('link', { name: /Abrir tarea: Ecuaciones lineales: práctica/ })).toHaveAttribute('href', '/estudiante/trabajo/tarea/a-1');
});
