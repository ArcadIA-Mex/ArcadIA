import { expect, test } from '@playwright/test';
import { login, logout, navTo } from './support';

/**
 * The grading loop, end to end through the UI: the teacher publishes an assignment, the
 * student submits it, the teacher reviews the AI draft score and releases it, and the
 * student sees the grade. Unreleased scores must never reach the student.
 */
test('assignment: publish, submit, review the AI draft, release, student sees the grade', async ({ page }) => {
  let title = '';

  await test.step('teacher generates and publishes an assignment', async () => {
    await login(page, 'docente');
    await navTo(page, 'CrearIA');
    await page.getByRole('link', { name: /^Tarea/ }).click();
    // Step 1: title, class and unit.
    await page.getByLabel('Título').fill('Despejar x: práctica guiada');
    await page.getByRole('button', { name: /^Despejar una incógnita/ }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    // Step 2: generate the questions with AI.
    await page.getByLabel('¿Qué tarea quieres crear?').fill('Practicar cómo despejar x');
    await page.getByRole('button', { name: 'Generar preguntas' }).click();
    await expect(page.getByText('Revisa la respuesta correcta de cada pregunta', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click();
    // Step 3: review and publish.
    await page.getByRole('button', { name: 'Publicar tarea' }).click();
    const heading = page.getByRole('heading', { level: 1, name: /práctica guiada$/ });
    await expect(heading).toBeVisible();
    title = (await heading.textContent()) ?? '';
    await logout(page);
  });

  await test.step('student answers and submits', async () => {
    await login(page, 'estudiante', { navigate: false });
    await navTo(page, 'Trabajo');
    await page.getByRole('link', { name: new RegExp(title) }).first().click();
    await page.getByLabel('Tu respuesta (1)').fill('Dejar la incógnita sola usando operaciones inversas.');
    await page.getByRole('radio', { name: 'x = 6' }).check();
    await page.getByRole('radio', { name: 'Verdadero' }).check();
    await page.getByLabel('Tu respuesta (4)').fill('Repartir el costo de una compra entre amigos.');
    await page.getByRole('button', { name: 'Entregar tarea' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Entregar tarea' }).click();
    // The submitted view titles the card and shows the status as a badge.
    await expect(page.getByRole('heading', { name: 'Tu docente está revisando tu tarea' })).toBeVisible();
    await expect(page.getByText('En revisión', { exact: true })).toBeVisible();
    await expect(page.getByText(/\d+ \/ 100/)).toHaveCount(0);
    await logout(page);
  });

  await test.step('teacher reviews the AI draft and releases the grade', async () => {
    await login(page, 'docente', { navigate: false });
    await navTo(page, 'Calificar');
    // Each assignment is a table row; its action opens the submissions waiting for review.
    await page.getByRole('row', { name: new RegExp(title) }).getByRole('link', { name: /^Revisar \d+ entregas?$/ }).click();
    // The roster links to each student's review panel, which is labelled with their name.
    await page.getByRole('link', { name: 'Valeria Ortiz Ramírez' }).click();
    const card = page.locator('[aria-label="Entrega de Valeria Ortiz Ramírez"]');
    await expect(card.getByText(/Propuesta de la IA: \d+/)).toBeVisible();
    await card.getByRole('button', { name: 'Revisar y publicar calificación' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Revisar y publicar calificación' }).click();
    await expect(page.getByText('Calificación publicada.')).toBeVisible();
    await logout(page);
  });

  await test.step('student sees the released grade', async () => {
    await login(page, 'estudiante', { navigate: false });
    await navTo(page, 'Trabajo');
    await page.getByRole('tab', { name: 'Calificadas' }).first().click();
    await expect(page.getByRole('link', { name: new RegExp(title) }).first()).toContainText(/\d+ \/ 100/);
  });
});
