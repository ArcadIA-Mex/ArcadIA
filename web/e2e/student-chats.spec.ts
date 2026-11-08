import { expect, test } from '@playwright/test';
import { login, navTo } from './support';

test('the textbook panel runs on the student assistant: flashcards for the section open in Mi estudio', async ({ page }) => {
  await login(page, 'estudiante');
  // In-app navigation keeps the mock data: Mi estudio plan → its section link → the textbook page.
  await page.getByRole('link', { name: 'Abrir Mi estudio' }).click();
  await page.getByRole('link', { name: /Plan para ecuaciones lineales/ }).click();
  await page.getByRole('link', { name: /Abrir sección: Despejar una incógnita/ }).click();
  await expect(page).toHaveURL(/\/estudiante\/materias\/.+\/seccion\/c-1-u1s1$/);
  const panel = page.getByRole('complementary', { name: 'Asistente de IA para esta sección' });
  await panel.getByRole('button', { name: 'Hazme tarjetas de repaso de esta sección' }).click();
  const open = panel.getByRole('link', { name: 'Abrir en Mi estudio' });
  await expect(open).toBeVisible();
  await expect(panel.getByText(/de 30 consultas hoy/)).toBeVisible();
  await open.click();
  await expect(page).toHaveURL(/\/estudiante\/estudio\/st-\d+$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Despejar una incógnita' })).toBeVisible();
  await expect(page.getByText('Tarjeta 1 de 5')).toBeVisible();
});

test('"Pedir ayuda" on an open assignment opens its own chat, with hints only', async ({ page }) => {
  await login(page, 'estudiante');
  await navTo(page, 'Trabajo');
  await page.getByRole('link', { name: /Ecuaciones lineales: práctica/ }).first().click();
  await page.getByRole('link', { name: 'Pedir ayuda' }).click();
  await expect(page).toHaveURL(/\/estudiante\/agentes\?work=a-1/);
  await expect(page.getByText('Sobre: Ecuaciones lineales: práctica')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Tu mensaje' })).toHaveValue('¿Me ayudas con este trabajo? Dame una pista para empezar.');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  await expect(page.getByText('Pista.')).toBeVisible();
  await expect(page).toHaveURL(/chat=/);
});

test('the unit page chat answers on the student assistant with its sources', async ({ page }) => {
  await login(page, 'estudiante');
  await page.goto('/estudiante/explorar/libro/Saberes%20y%20pensamiento%20cient%C3%ADfico.%20Segundo%20grado/unidad/c-1-u1?nombre=Ecuaciones%20lineales&materia=Saberes%20y%20pensamiento%20cient%C3%ADfico');
  await page.getByRole('dialog', { name: 'Antes de empezar' }).getByRole('button', { name: 'Entendido' }).click({ timeout: 3000 }).catch(() => undefined);
  await page.getByRole('textbox', { name: 'Escribe tu pregunta' }).fill('Explícame qué es una incógnita');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByText(/es un tema de tu libro/)).toBeVisible();
  await expect(page.getByText(/Fuentes: Saberes y pensamiento científico\. Segundo grado/)).toBeVisible();
});
