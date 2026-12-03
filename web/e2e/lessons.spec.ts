import { expect, test } from '@playwright/test';
import { login, navTo, passClickThrottle } from './support';

test('teacher generates a lesson plan, edits it and saves', async ({ page }) => {
  await login(page, 'docente');
  await navTo(page, 'Recursos');
  await page.getByRole('link', { name: /Planes de clase/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Planes de clase' })).toBeVisible();

  await page.getByLabel('Duración (minutos)').fill('45');
  await page.getByRole('button', { name: /Proporcionalidad directa/ }).click();
  await page.getByRole('button', { name: 'Generar plan' }).click();

  await expect(page).toHaveURL(/\/docente\/lecciones\/l-\d+$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Proporcionalidad directa' })).toBeVisible();
  await expect(page.getByText('Las secciones suman 45 de 45 minutos.')).toBeVisible();

  // Edit the plan: objective, an activity, a new closing activity and the minutes.
  await page.getByLabel('Título del plan').fill('Tablas de proporcionalidad');
  await page.getByRole('textbox', { name: 'Objetivo' }).fill('Calcular la constante de proporcionalidad en tablas de variación.');
  const desarrollo = page.getByRole('region', { name: 'Desarrollo' });
  await desarrollo.getByRole('textbox', { name: 'Actividad 1 de Desarrollo', exact: true }).fill('Resuelvan juntos la primera tabla de la página 98.');
  const cierre = page.getByRole('region', { name: 'Cierre' });
  await cierre.getByRole('button', { name: 'Agregar actividad' }).click();
  await cierre.getByRole('textbox', { name: 'Actividad 2 de Cierre', exact: true }).fill('Boleto de salida con una tabla nueva.');

  // Minutes that don't add up are caught before saving.
  const desarrolloMinutes = desarrollo.getByLabel('Minutos de Desarrollo');
  const minutes = Number(await desarrolloMinutes.inputValue());
  await desarrolloMinutes.fill(String(minutes + 5));
  await page.getByRole('button', { name: 'Guardar plan' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'pero la clase dura 45' })).toBeVisible();
  await page.getByLabel('Duración (minutos)').fill('50');
  await passClickThrottle(page);
  await page.getByRole('button', { name: 'Guardar plan' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Plan guardado' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Tablas de proporcionalidad' })).toBeVisible();

  // The list shows the saved plan, and opening it again keeps the edits.
  await page.getByRole('link', { name: 'Planes de clase' }).first().click();
  const row = page.getByRole('row', { name: /Tablas de proporcionalidad/ });
  await expect(row).toContainText('50');
  await row.getByRole('link').click();
  await expect(page.getByRole('textbox', { name: 'Objetivo' })).toHaveValue('Calcular la constante de proporcionalidad en tablas de variación.');
  await expect(page.getByRole('region', { name: 'Cierre' }).getByRole('textbox', { name: 'Actividad 2 de Cierre', exact: true })).toHaveValue('Boleto de salida con una tabla nueva.');
});

test('a section without a textbook source is flagged', async ({ page }) => {
  await login(page, 'docente');
  await navTo(page, 'Recursos');
  await page.getByRole('link', { name: /Planes de clase/ }).click();
  await page.getByRole('link', { name: 'Despejar la incógnita en ecuaciones lineales' }).click();
  await expect(page.getByRole('region', { name: 'Cierre' }).getByText('Sin fuente')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Desarrollo' }).getByText('Sin fuente')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Fuentes de Desarrollo' }).getByRole('listitem')).toHaveCount(2);
});
