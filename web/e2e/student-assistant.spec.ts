import { expect, test } from '@playwright/test';
import { login, navTo } from './support';

test('student asks the assistant for flashcards on a section and opens them in Mi estudio', async ({ page }) => {
  await login(page, 'estudiante');
  await navTo(page, 'IA');
  await expect(page.getByRole('heading', { level: 1, name: 'Asistente IA' })).toBeVisible();
  await expect(page.getByText(/de \d+ consultas hoy/)).toBeVisible();

  // The chips say what the chat is about; the section can change mid-chat.
  await page.getByRole('combobox', { name: 'Materia' }).selectOption('Saberes y pensamiento científico');
  await page.getByRole('combobox', { name: 'Sección' }).selectOption('c-1-u1s1');
  await page.getByRole('textbox', { name: 'Tu mensaje' }).fill('Hazme tarjetas de repaso de esta sección');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();

  const open = page.getByRole('link', { name: 'Abrir en Mi estudio' });
  await expect(open).toBeVisible();
  await expect(page.getByText('Se guardó en Mi estudio. Solo tú lo ves.')).toBeVisible();
  await open.click();
  await expect(page).toHaveURL(/\/estudiante\/estudio\/st-\d+$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Despejar una incógnita' })).toBeVisible();
  await expect(page.getByText('Tarjeta 1 de 5')).toBeVisible();

  // Back in the same conversation, a question from open homework gets a hint, not the answer.
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Abrir en Mi estudio' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Tu mensaje' }).fill('¿Cuál es el valor de x en x + 7 = 12?');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  await expect(page.getByText('Pista.')).toBeVisible();
  await expect(page.getByText('Este trabajo sigue pendiente, así que te doy pistas y no la respuesta.')).toBeVisible();
});

test('an old agent link opens the assistant with its prompt ready', async ({ page }) => {
  await login(page, 'estudiante');
  await page.getByRole('link', { name: 'Mis materias' }).first().click();
  await page.getByRole('link', { name: /Saberes y pensamiento científico/ }).first().click();
  await page.getByRole('link', { name: /ResumIA/ }).first().click();
  await expect(page).toHaveURL(/\/estudiante\/agentes\?/);
  await expect(page.getByRole('textbox', { name: 'Tu mensaje' })).toHaveValue('Resume este tema');
  await expect(page.getByRole('combobox', { name: 'Materia' })).toHaveValue('Saberes y pensamiento científico');
});
