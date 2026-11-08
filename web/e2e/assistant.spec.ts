import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { login, seriousViolations } from './support';

test('teacher asks the assistant for a quiz, reviews the draft in the wizard and publishes it', async ({ page }) => {
  await login(page, 'docente');
  await page.goto('/docente/ia');
  await expect(page.getByRole('heading', { level: 1, name: 'Asistente IA' })).toBeVisible();
  await page.getByLabel('Clase del mensaje').selectOption('c-1');
  await page.getByRole('textbox', { name: 'Tu mensaje' }).fill('Haz un cuestionario de triángulos');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();

  // The mock answers 202 and finishes on the first poll.
  const card = page.getByRole('log', { name: 'Mensajes' });
  await expect(card.getByRole('heading', { name: 'Cuestionario: Triángulos' })).toBeVisible();
  await expect(card.getByText('Tus estudiantes no lo verán hasta que lo publiques.')).toBeVisible();
  const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(seriousViolations(a11y.violations)).toEqual([]);
  await card.getByRole('link', { name: 'Revisar cuestionario' }).click();

  // The wizard reads ?draft= and opens at review with the assistant's questions.
  await expect(page).toHaveURL(/\/docente\/quizzes\/nuevo\?draft=[^&]+&from=assistant$/);
  await expect(page.getByText('Este borrador lo creó el asistente. Revísalo antes de publicar.')).toBeVisible();
  await expect(page.getByLabel('Pregunta 1', { exact: true })).toHaveValue('¿Cuánto suman los ángulos interiores de un triángulo?');
  await page.getByRole('button', { name: 'Publicar cuestionario' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publicar cuestionario' }).click();
  await expect(page).toHaveURL(/\/docente\/quizzes\/[^/?]+$/);
  await expect(page.getByRole('heading', { level: 1, name: /^Cuestionario \d+$/ })).toBeVisible();
});

test('teacher asks the assistant for a lesson plan and opens it in the lesson editor', async ({ page }) => {
  await login(page, 'docente');
  await page.goto('/docente/ia');
  await page.getByLabel('Clase del mensaje').selectOption('c-1');
  await page.getByRole('textbox', { name: 'Tu mensaje' }).fill('Haz un plan de clase de triángulos de 45 minutos');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();

  const log = page.getByRole('log', { name: 'Mensajes' });
  await expect(log.getByRole('heading', { name: 'Triángulos' })).toBeVisible();
  await expect(log.getByText('Revísalo y ajústalo antes de la clase.')).toBeVisible();
  await expect(log.getByText('45 min', { exact: true })).toBeVisible();
  const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(seriousViolations(a11y.violations)).toEqual([]);
  await log.getByRole('link', { name: 'Abrir plan de clase' }).click();

  // The plan the assistant saved opens in the editor, at its own id.
  await expect(page).toHaveURL(/\/docente\/lecciones\/[^/?]+$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Triángulos' })).toBeVisible();
  await expect(page.getByLabel('Duración (minutos)')).toHaveValue('45');
});
