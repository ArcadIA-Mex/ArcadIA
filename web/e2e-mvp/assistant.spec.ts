import { expect, test, type Page } from '@playwright/test';
import { logout } from '../e2e/support';

async function login(page: Page, email: string, home: string) {
  await page.goto('/ingresar');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill('Test1234!');
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(new RegExp(`${home}(/|$)`));
  // Students see the privacy notice once per live session.
  if (home === '/estudiante') {
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button').last().click();
  }
}

test('real API: a dashboard prompt reaches the assistant, which drafts a quiz the teacher publishes for students', async ({ page }) => {
  const errors: string[] = [];
  const crashes: string[] = [];
  page.on('pageerror', error => crashes.push(error.message));
  page.on('response', r => { if (r.url().includes(':3321/api/') && r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });

  await login(page, 'teacher1@test.com', '/docente');
  // The dashboard panel hands its prompt to the assistant page, which sends it once.
  const panel = page.getByRole('region', { name: '¿Qué te gustaría enseñar hoy?' });
  await panel.getByRole('textbox', { name: 'Tu pregunta' }).fill('¿Cómo explico la suma de ángulos?');
  await panel.getByRole('button', { name: 'Enviar mensaje' }).click();
  await expect(page).toHaveURL(/\/docente\/ia\?chat=[\w-]+$/);
  const log = page.getByRole('log', { name: 'Mensajes' });
  await expect(log.getByText('Respuesta de prueba.')).toBeVisible();
  await expect(log.getByText('¿Cómo explico la suma de ángulos?', { exact: true })).toHaveCount(1);

  // A quiz for class 7A, picked on the chip.
  await page.getByLabel('Clase del mensaje').selectOption('class-7a-saberes');
  await page.getByRole('textbox', { name: 'Tu mensaje' }).fill('Haz un cuestionario de triángulos');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  await expect(log.getByRole('heading', { name: 'Cuestionario: Triángulos y ángulos' })).toBeVisible({ timeout: 30_000 });
  await expect(log.getByText('2° de secundaria · A · Saberes y Pensamiento Científico')).toBeVisible();

  // A reload rebuilds the conversation from the saved chat and its turns.
  await page.reload();
  await expect(log.getByText('Respuesta de prueba.')).toBeVisible();
  await log.getByRole('link', { name: 'Revisar cuestionario' }).click();

  await expect(page).toHaveURL(/\/docente\/quizzes\/nuevo\?draft=[\w-]+&from=assistant$/);
  await expect(page.getByText('Este borrador lo creó el asistente. Revísalo antes de publicar.')).toBeVisible();
  await expect(page.getByLabel('Pregunta 1', { exact: true })).not.toHaveValue('');
  await page.getByRole('button', { name: 'Publicar cuestionario' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publicar cuestionario' }).click();
  await expect(page).toHaveURL(/\/docente\/quizzes\/[\w-]+$/);
  const quizId = page.url().split('/').pop()!;
  await logout(page);

  await login(page, 'student1@test.com', '/estudiante');
  await page.goto('/estudiante/trabajo');
  await expect(page.locator(`a[href="/estudiante/trabajo/quiz/${quizId}"]`)).toBeVisible();
  expect(errors).toEqual([]);
  expect(crashes).toEqual([]);
});
