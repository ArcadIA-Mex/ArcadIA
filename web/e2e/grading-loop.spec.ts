import { expect, test } from '@playwright/test';
import { login, logout, navTo } from './support';

/**
 * The MVP grading loop, end to end through the UI: the teacher publishes an assignment,
 * the student submits it, the teacher reviews the AI draft and releases it, and the student
 * sees the grade. Drafts must never reach the student.
 */
test('assignment: publish, submit, AI draft, release, student sees the grade', async ({ page }) => {
  const title = 'Despejar una incógnita: práctica guiada';

  await test.step('teacher generates and publishes an assignment', async () => {
    await login(page, 'docente');
    await navTo(page, 'Tareas');
    await page.getByRole('link', { name: 'Nueva tarea' }).first().click();
    await page.getByRole('button', { name: /Despejar una incógnita/ }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByLabel('¿Qué tipo de preguntas quieres incluir?').fill('Practicar cómo despejar x');
    await page.getByRole('button', { name: 'Generar con IA' }).click();
    await expect(page.getByRole('heading', { name: /Vista previa de preguntas \([1-9]/ })).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('heading', { name: '3. Revisar y publicar' })).toBeVisible();
    await page.getByRole('button', { name: 'Publicar tarea' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await logout(page);
  });

  await test.step('student answers and submits', async () => {
    await login(page, 'estudiante', { navigate: false });
    await navTo(page, 'Trabajo');
    await page.getByRole('link', { name: new RegExp(title) }).click();
    await page.getByLabel('Tu respuesta (1)').fill('Dejar la incógnita sola usando operaciones inversas.');
    await page.getByRole('radio', { name: 'x = 6' }).check();
    await page.getByRole('radio', { name: 'Verdadero' }).check();
    await page.getByLabel('Tu respuesta (4)').fill('Repartir el costo de una compra entre amigos.');
    await page.getByRole('button', { name: 'Entregar tarea' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Entregar tarea' }).click();
    await expect(page.getByText('Tu docente está revisando tu tarea')).toBeVisible();
    await expect(page.getByText(/de 100/)).toHaveCount(0);
    await logout(page);
  });

  await test.step('teacher approves the AI draft and releases it', async () => {
    await login(page, 'docente', { navigate: false });
    await navTo(page, 'Tareas');
    await page.getByRole('link', { name: title }).click();
    // Submitting drafts a grade right away, so there is nothing left for "Calificar con IA".
    const row = page.getByRole('row', { name: /Valeria Ortiz Ramírez/ });
    await expect(row).toContainText('Borrador IA');
    await expect(page.getByRole('button', { name: 'Calificar con IA' })).toBeDisabled();
    await page.getByRole('button', { name: 'Aprobar borradores' }).click();
    // Anchored to the toast: the page also says "Los estudiantes solo ven calificaciones publicadas."
    await expect(page.getByText(/^\d+ calificaci(ón|ones) aprobadas?\.$/)).toBeVisible();
    await page.getByRole('button', { name: 'Publicar aprobadas' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Publicar aprobadas' }).click();
    await expect(page.getByText(/^\d+ calificaci(ón|ones) publicadas?\.$/)).toBeVisible();
    await logout(page);
  });

  await test.step('student sees the released grade', async () => {
    await login(page, 'estudiante', { navigate: false });
    await navTo(page, 'Trabajo');
    await page.getByRole('tab', { name: 'Calificadas' }).click();
    const item = page.getByRole('listitem').filter({ hasText: title });
    await expect(item).toContainText(/\d+ \/ 100/);
  });
});
