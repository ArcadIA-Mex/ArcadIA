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

test('a photo of open homework attached in the chat gets hints only', async ({ page }) => {
  await login(page, 'estudiante');
  await navTo(page, 'IA');
  await page.getByRole('button', { name: 'Adjuntar archivos' }).click();
  await expect(page.getByText(/Cada archivo usa 1 consulta/)).toBeVisible();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64');
  await page.getByLabel('Arrastra tus archivos aquí o elige uno').setInputFiles({ name: 'tarea.png', mimeType: 'image/png', buffer: png });
  const chips = page.getByRole('list', { name: 'Archivos adjuntos' });
  await expect(chips.getByText('tarea.png', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar mensaje' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Tu mensaje' }).fill('¿Me ayudas con esta hoja?');
  await expect(page.getByRole('button', { name: 'Enviar mensaje' })).toBeEnabled();
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  await expect(page.getByText('Pista.')).toBeVisible();
  // The sent message keeps its file chip.
  await expect(page.getByRole('log').getByText('tarea.png', { exact: true })).toBeVisible();
});
