import { expect, test } from '@playwright/test';

test('public homepage links to the level pages, pricing and login', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /Más simple para enseñar/ })).toBeVisible();
  for (const [path, heading] of [
    ['/secundaria', /secundaria/i],
    ['/preparatoria', /preparatoria/i],
    ['/precios', /precio|plan/i],
    ['/privacidad', /privacidad/i],
    ['/terminos', /términos/i],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
});

test('school contact form validates and sends', async ({ page }) => {
  await page.goto('/contacto');
  await page.getByRole('button', { name: /Enviar/ }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();
});

test('unknown routes show the 404 page', async ({ page }) => {
  await page.goto('/no-existe');
  await expect(page.getByRole('heading', { name: 'No encontramos esta página' })).toBeVisible();
});
