import type { Page } from '@playwright/test';

/** Quiz, Tareas, and Calificar are hidden tabs — reached via Perfil → "Acceso rápido". */
async function viaQuickAccess(page: Page, label: string) {
  await page.getByText('Perfil', { exact: true }).last().click();
  await page.waitForTimeout(800);
  await page.getByText(label, { exact: true }).last().click();
  await page.waitForTimeout(1500);
}

export async function goToQuiz(page: Page) {
  await viaQuickAccess(page, 'Crear Quiz');
}

export async function goToTareasNueva(page: Page) {
  await viaQuickAccess(page, 'Crear Tarea');
}

export async function goToCalificar(page: Page) {
  await viaQuickAccess(page, 'Calificar Trabajo');
}

export async function goToExportar(page: Page) {
  await page.getByText('Exportar', { exact: true }).last().click();
  await page.waitForTimeout(1000);
}

export async function goToTrabajo(page: Page) {
  // Student bottom tab, visible after student login.
  await page.getByText('Trabajo', { exact: true }).last().click();
  await page.waitForTimeout(1000);
}

/**
 * Selects Año / Sección on the Quiz / Exportar class picker. Materia is
 * derived automatically once Año+Sección narrow to one class, matching
 * ClassHierarchyPicker's cascading behaviour.
 *
 * `.last()` is deliberate: React Native Web renders an invisible, zero-layout
 * text clone before the real pressable one (used for its own text-measurement),
 * so `getByText(...).first()` silently clicks a clone that does nothing —
 * the picker looks unresponsive even though Playwright reports success.
 */
export async function pickClass(page: Page, anio: 'Primero de secundaria' | 'Segundo de secundaria', seccion: string) {
  await page.getByText(anio, { exact: true }).last().click();
  await page.waitForTimeout(400);
  await page.getByText(seccion, { exact: true }).last().click();
  await page.waitForTimeout(600);
}
