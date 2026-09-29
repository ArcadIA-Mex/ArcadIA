import type { Page } from '@playwright/test';

/** The web app (web/) has real, role-prefixed routes, so every screen is a direct URL. */
export async function goToQuiz(page: Page) {
  await page.goto('/docente/quizzes/nuevo');
  await page.getByRole('heading', { name: 'Nuevo quiz' }).waitFor();
}

export async function goToTareasNueva(page: Page) {
  await page.goto('/docente/tareas/nueva');
  await page.getByRole('heading', { name: 'Nueva tarea' }).waitFor();
}

/** Grading starts from the assignment list; each assignment has review and batch upload. */
export async function goToCalificar(page: Page) {
  await page.goto('/docente/tareas');
  await page.getByRole('heading', { name: 'Tareas', level: 1 }).waitFor();
}

export async function goToExportar(page: Page) {
  await page.goto('/docente/exportar');
}

export async function goToTrabajo(page: Page) {
  await page.goto('/estudiante/trabajo');
  await page.getByRole('list', { name: 'Tareas y quizzes' }).waitFor();
}

const GRADE_LABEL = {
  'Primero de secundaria': '1° de secundaria',
  'Segundo de secundaria': '2° de secundaria',
  'Tercero de secundaria': '3° de secundaria',
} as const;

/**
 * Picks the class in the "Clase" select. Options read "2° de secundaria · Grupo A · Materia";
 * the Expo names (Primero/Segundo/Tercero de secundaria) are kept so specs read the same.
 */
export async function pickClass(page: Page, anio: keyof typeof GRADE_LABEL, seccion: string) {
  const select = page.getByRole('combobox', { name: 'Clase', exact: true });
  const wanted = (o: string) => o.startsWith(GRADE_LABEL[anio]) && o.includes(`Grupo ${seccion} `);
  // The page header renders before the class list loads, so wait for the option itself.
  let options: string[] = [];
  for (let i = 0; i < 60 && !options.some(wanted); i++) {
    options = await select.locator('option').allTextContents().catch(() => []);
    if (!options.some(wanted)) await page.waitForTimeout(250);
  }
  const match = options.find(wanted);
  if (!match) throw new Error(`No class "${anio} ${seccion}" in: ${options.join(' | ')}`);
  await select.selectOption({ label: match });
  await page.waitForTimeout(600);
}

/** Selects a unit in the curriculum picker (replaces Expo's suggested-topic chips). */
export async function pickUnit(page: Page, title: string) {
  await page.getByLabel('Buscar unidad').fill(title.slice(0, 40));
  await page.getByRole('list', { name: 'Unidad del libro' }).getByRole('button', { name: new RegExp(escape(title)) }).first().click();
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
