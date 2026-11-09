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
  await page.goto('/docente/tareas/nueva');
  // Step 1: title and class.
  await page.getByLabel('Título', { exact: true }).fill('Triángulos: práctica');
  await page.getByLabel('Clase', { exact: true }).selectOption('class-7a-saberes');
  await page.getByRole('button', { name: 'Continuar' }).click();
  // Step 2: generate the questions with AI.
  await page.getByLabel('¿Qué tarea quieres crear?').fill('Practicar triángulos');
  await page.getByRole('button', { name: 'Generar preguntas' }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  // Step 3: review and publish with a date that can be found in the calendar.
  const dueDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now() + 3 * 86400_000);
  await page.getByLabel('Fecha de entrega', { exact: true }).fill(dueDay);
  await page.getByRole('button', { name: 'Publicar tarea' }).click();
  await expect(page).not.toHaveURL(/\/nueva$/);
  await expect(page).toHaveURL(/\/docente\/tareas\/[a-z0-9-]+$/);
  const teacherUrl = page.url();
  const assignmentId = teacherUrl.split('/').pop()!;
  await expect(page.getByRole('heading', { name: 'Triángulos: práctica' })).toBeVisible();
  await logout(page);

  await login(page, 'student1@test.com', '/estudiante');
  // web/'s explore URL now lands on Mis materias.
  await page.goto('/estudiante/explorar');
  await expect(page).toHaveURL(/\/estudiante\/notas$/);
  await page.getByRole('link', { name: /Saberes y Pensamiento Científico/ }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Saberes y Pensamiento Científico' })).toBeVisible();
  await page.goto('/estudiante/agentes/explica');
  // The student assistant: the old agent link opens it with a starter prompt, replaced here.
  await page.getByRole('textbox', { name: 'Tu mensaje' }).fill('¿Cómo construyo un triángulo?');
  await translateButton(page.getByRole('button', { name: 'Enviar mensaje' }));
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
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
  // The submitted view titles the card and shows the status as a badge.
  await expect(page.getByRole('heading', { name: 'Tu docente está revisando tu tarea' })).toBeVisible();
  await expect(page.getByText('En revisión', { exact: true })).toBeVisible();
  await expect(page.getByText('17 / 20')).toHaveCount(0);
  await page.goto('/estudiante/trabajo');
  await page.getByRole('tab', { name: 'Entregadas', exact: true }).first().click();
  await expect(page.getByRole('link', { name: /Triángulos: práctica/ })).toBeVisible();
  await logout(page);

  await login(page, 'teacher1@test.com', '/docente');
  await page.goto('/docente/monitor');
  await expect(page.getByText('¿Cómo construyo un triángulo?', { exact: true })).toBeVisible();
  await page.goto('/docente/calendario');
  await page.getByLabel('Semana de la fecha').fill(dueDay);
  const reviewQueue = page.getByRole('complementary', { name: 'Por revisar' });
  await expect(reviewQueue.getByRole('link', { name: /Triángulos: práctica/ })).toHaveAttribute('href', `/docente/tareas/${assignmentId}`);
  await expect(page.locator('section[aria-labelledby="calendar-week-title"]').getByRole('link', { name: /Fecha de entrega.*Triángulos: práctica/ })).toBeVisible();
  await reviewQueue.getByRole('link', { name: /Triángulos: práctica/ }).click();
  // The review page opens on the class roster; the student's name opens their submission.
  await page.getByRole('link', { name: 'Ana Prueba', exact: true }).click();
  await expect(page.getByText('Propuesta de la IA: 17')).toBeVisible();
  await page.getByLabel('Calificación (0–20)').fill('18');
  await page.getByRole('button', { name: 'Editar comentarios' }).click();
  await page.getByLabel('Comentarios para el estudiante').fill('Buen trabajo; revisa la justificación.');
  const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(seriousViolations(a11y.violations)).toEqual([]);
  await translateButton(page.getByRole('button', { name: 'Revisar y publicar calificación', exact: true }));
  await page.getByRole('button', { name: 'Revisar y publicar calificación', exact: true }).click();
  await translateButton(page.getByRole('dialog').getByRole('button', { name: 'Revisar y publicar calificación' }));
  await page.getByRole('dialog').getByRole('button', { name: 'Revisar y publicar calificación' }).click();
  await expect(page.getByText('Calificación publicada.')).toBeVisible();
  await page.getByRole('navigation').getByRole('link', { name: 'Calendario', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Por revisar' }).getByRole('link', { name: /Triángulos: práctica/ })).toHaveCount(0);
  await logout(page);

  await login(page, 'student1@test.com', '/estudiante', false);
  await page.goto(`/estudiante/trabajo/tarea/${assignmentId}`);
  await expect(page.getByText('18 / 20')).toBeVisible();
  await expect(page.getByText('Buen trabajo; revisa la justificación.')).toBeVisible();
  await logout(page);
  await login(page, 'admin@test.com', '/admin', false);
  await page.goto('/admin/uso-docente');
  await expect(page.getByRole('heading', { name: 'Uso de funciones docentes', exact: true })).toBeVisible();
  await expect(page.getByText('Creación completada · Servidor', { exact: true })).toBeVisible();
  await expect(page.getByText('Publicación completada · Servidor', { exact: true })).toBeVisible();
  await expect(page.getByText('Intento · Navegador', { exact: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
  expect(crashes).toEqual([]);
});
