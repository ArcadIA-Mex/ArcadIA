import { expect, test, type Page, type Locator } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { logout, seriousViolations } from '../e2e/support';

async function login(page: Page, email: string, home: string, showNotice = true) {
  await page.goto('/ingresar');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill('Test1234!');
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(new RegExp(`${home}(/|$)`));
  // Student notices are shown per live session until persisted acknowledgement is implemented.
  if (home === '/estudiante' && showNotice) {
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button').last().click();
  }
}

// Reproduce the DOM edits made by native page translators without an external service.
async function translateButton(button: Locator) {
  await button.evaluate(element => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    while (walker.nextNode()) texts.push(walker.currentNode as Text);
    for (const text of texts) {
      const font = document.createElement('font');
      font.textContent = text.textContent;
      text.parentNode!.replaceChild(font, text);
    }
  });
}

test('real API: admin setup, teacher assignment, student submission, reviewed release', async ({ page }) => {
  const errors: string[] = [];
  const crashes: string[] = [];
  page.on('pageerror', error => crashes.push(error.message));
  page.on('response', r => { if (r.url().includes(':3321/api/') && r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });

  await login(page, 'admin@test.com', '/admin');
  await page.goto('/admin/clases');
  await page.getByLabel('Docente asignado').selectOption('user-teacher1');
  await page.getByLabel('Grupo', { exact: true }).fill('C');
  await page.getByLabel('Materia', { exact: true }).fill('Lenguajes');
  await page.getByRole('button', { name: 'Nueva clase', exact: true }).click();
  await page.getByRole('link', { name: /C · Lenguajes/ }).click();
  await page.getByLabel('Inicio', { exact: true }).fill('09:00');
  await page.getByLabel('Fin', { exact: true }).fill('09:50');
  await page.getByRole('button', { name: 'Guardar horario' }).click();
  await expect(page.getByText('Horario guardado.')).toBeVisible();
  await logout(page);

  await login(page, 'teacher1@test.com', '/docente');
  await page.getByRole('link', { name: 'Nueva tarea', exact: true }).click();
  await page.getByRole('combobox', { name: 'Idioma' }).selectOption('en');
  await expect(page.getByRole('heading', { name: 'New assignment', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Language' }).selectOption('es');
  await page.getByLabel('Clase', { exact: true }).selectOption('class-7a-saberes');
  await page.getByLabel('Título de la tarea').fill('Triángulos: práctica');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('¿Qué tipo de preguntas quieres incluir?').fill('Practicar triángulos');
  await page.getByRole('button', { name: 'Generar con IA' }).click();
  await expect(page.getByRole('heading', { name: /Vista previa de preguntas \([1-9]/ })).toBeVisible();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: '3. Revisar y publicar' })).toBeVisible();
  await page.getByRole('button', { name: 'Publicar tarea' }).click();
  await expect(page).not.toHaveURL(/\/nueva$/);
  await expect(page).toHaveURL(/\/docente\/tareas\/[a-z0-9-]+$/);
  const teacherUrl = page.url();
  const assignmentId = teacherUrl.split('/').pop()!;
  await expect(page.getByRole('heading', { name: 'Triángulos: práctica' })).toBeVisible();
  await logout(page);

  await login(page, 'student1@test.com', '/estudiante');
  await page.goto('/estudiante/explorar');
  await page.getByRole('link', { name: /^Saberes y Pensamiento Científico\s*\d+ unidades$/ }).click();
  await expect(page.getByRole('link', { name: /Libro de Saberes y Pensamiento Científico/ })).toBeVisible();
  await page.goto('/estudiante/agentes/explica');
  await page.getByLabel('Materia (opcional)').selectOption('Saberes y Pensamiento Científico');
  await page.getByLabel('Escribe tu pregunta').fill('¿Cómo construyo un triángulo?');
  await translateButton(page.getByRole('button', { name: 'Enviar', exact: true }));
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByText('Respuesta de prueba.')).toBeVisible();
  await page.goto(`/estudiante/trabajo/tarea/${assignmentId}`);
  await page.getByLabel('Tu respuesta (1)').fill('El ángulo mide 50 grados.');
  await page.getByLabel('Tu respuesta (2)').fill('No: 3 + 4 es menor que 8.');
  await logout(page);
  await login(page, 'student2@test.com', '/estudiante');
  await page.goto(`/estudiante/trabajo/tarea/${assignmentId}`);
  await expect(page.getByLabel('Tu respuesta (1)')).toHaveValue('');
  await page.goto('/estudiante/agentes/explica');
  await expect(page.getByText('¿Cómo construyo un triángulo?', { exact: true })).toHaveCount(0);
  await logout(page);
  await login(page, 'student1@test.com', '/estudiante', false);
  await page.goto(`/estudiante/trabajo/tarea/${assignmentId}`);
  await expect(page.getByLabel('Tu respuesta (1)')).toHaveValue('El ángulo mide 50 grados.');
  await translateButton(page.getByRole('button', { name: 'Entregar tarea', exact: true }));
  await page.getByRole('button', { name: 'Entregar tarea', exact: true }).click();
  await translateButton(page.getByRole('dialog').getByRole('button', { name: 'Entregar tarea' }));
  await page.getByRole('dialog').getByRole('button', { name: 'Entregar tarea' }).click();
  await expect(page.getByText('Tu docente está revisando tu tarea')).toBeVisible();
  await expect(page.getByText('17 / 20')).toHaveCount(0);
  await page.goto('/estudiante/trabajo');
  await page.getByRole('tab', { name: 'Entregadas', exact: true }).click();
  await expect(page.getByRole('link', { name: /Triángulos: práctica/ })).toBeVisible();
  await logout(page);

  await login(page, 'teacher1@test.com', '/docente');
  await page.goto('/docente/monitor');
  await expect(page.getByText('¿Cómo construyo un triángulo?', { exact: true })).toBeVisible();
  await page.goto(teacherUrl);
  await expect(page.getByText('Propuesta de la IA: 17')).toBeVisible();
  await page.getByLabel('Calificación (0–20)').fill('18');
  await page.getByLabel('Comentarios para el estudiante').fill('Buen trabajo; revisa la justificación.');
  const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(seriousViolations(a11y.violations)).toEqual([]);
  await translateButton(page.getByRole('button', { name: 'Revisar y publicar calificación', exact: true }));
  await page.getByRole('button', { name: 'Revisar y publicar calificación', exact: true }).click();
  await translateButton(page.getByRole('dialog').getByRole('button', { name: 'Revisar y publicar calificación' }));
  await page.getByRole('dialog').getByRole('button', { name: 'Revisar y publicar calificación' }).click();
  await expect(page.getByText('Calificación publicada.')).toBeVisible();
  await logout(page);

  await login(page, 'student1@test.com', '/estudiante', false);
  await page.goto(`/estudiante/trabajo/tarea/${assignmentId}`);
  await expect(page.getByText('18 / 20')).toBeVisible();
  await expect(page.getByText('Buen trabajo; revisa la justificación.')).toBeVisible();
  await page.goto('/estudiante/trabajo/quiz/deferred');
  await expect(page.getByRole('heading', { name: 'Disponible en una próxima etapa' })).toBeVisible();
  expect(errors).toEqual([]);
  expect(crashes).toEqual([]);
});
