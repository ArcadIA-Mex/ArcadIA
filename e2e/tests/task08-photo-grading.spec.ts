import { test } from '@playwright/test';
import { writeFileSync } from 'fs';
import { goToCalificar } from '../helpers/nav';
import { printBlock, clickText } from '../helpers/scrape';

test.use({ storageState: 'auth/teacher.json' });

/**
 * TASK-08 — Reframe or redesign the photo-based auto-grading feature.
 *
 * "Requires students to write on paper, photograph their answers, upload,
 * and have the AI 'grade' them... the teacher still has to review
 * everything. Either (a) improve OCR accuracy and show confidence scores,
 * or (b) reposition as 'grading assistance' rather than 'automatic grading'."
 *
 * This walks the bulk-upload grading wizard (Calificar Trabajo → bulk mode),
 * uploads a stand-in text file (a real handwriting photo isn't available in
 * this environment — the upload/review mechanics are identical regardless
 * of file type; only OCR quality itself would differ), and reports on the
 * exact language and any confidence/review signals the UI currently shows.
 */
test('TASK-08: observe the bulk photo/document grading flow and its messaging', async ({ page }) => {
  await page.goto('/home');
  await goToCalificar(page);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'test-results/task08-01-calificar-home.png', fullPage: true });

  await clickText(page, 'Calificación masiva con IA');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/task08-02-bulk-entry.png', fullPage: true });

  const setupText = await page.locator('body').innerText();
  console.log('\n--- Copy on the bulk-grading setup screen ---');
  console.log(setupText.slice(0, 1500));

  const mentionsPhoto = /foto|photo|fotografía|imagen/i.test(setupText);
  const mentionsAutomatic = /automátic|automatic/i.test(setupText);
  const mentionsAssistance = /asistencia|ayuda|borrador|revisa|revisar/i.test(setupText);
  console.log(`\nMentions photo/image explicitly: ${mentionsPhoto}`);
  console.log(`Frames it as "automatic": ${mentionsAutomatic}`);
  console.log(`Frames it as assistance / requiring review: ${mentionsAssistance}`);

  // Fill the rubric (required before upload becomes available) and continue.
  const rubricBox = page.locator('textarea').first();
  if (await rubricBox.count() > 0) {
    await rubricBox.fill('Otorga 10 puntos si la respuesta menciona la desigualdad del triángulo correctamente.');
    await clickText(page, 'Continuar: subir documentos').catch(() => {});
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'test-results/task08-03-upload-step.png', fullPage: true });

    const uploadStepText = await page.locator('body').innerText();
    console.log('\n--- Copy on the upload step ---');
    console.log(uploadStepText.slice(0, 1000));

    // Try to actually push a file through, to see the review/confidence UI.
    const filePath = '/tmp/task08-stand-in-answer.txt';
    writeFileSync(filePath, 'La suma de dos lados de un triangulo debe ser mayor que el tercer lado.');
    const fileInput = page.locator('input[type="file"]');
    if (await fileInput.count() > 0) {
      await fileInput.first().setInputFiles(filePath);
      await page.waitForTimeout(2000);
      await page.screenshot({ path: 'test-results/task08-04-file-added.png', fullPage: true });

      const gradeNowBtn = page.getByText(/Calificar|Iniciar calificación/i);
      if (await gradeNowBtn.count() > 0) {
        await gradeNowBtn.last().click();
        console.log('Grading uploaded document... (~10-20s)');
        await page.waitForTimeout(15_000);
        await page.screenshot({ path: 'test-results/task08-05-graded.png', fullPage: true });
        const resultText = await page.locator('body').innerText();
        console.log('\n--- Copy after grading ---');
        console.log(resultText.slice(0, 1500));
        const hasConfidence = /confianza|confidence|precisión/i.test(resultText);
        console.log(`\nShows a confidence/accuracy signal for the teacher to know what to double-check: ${hasConfidence}`);
      }
    } else {
      console.log('(no file input found on this step — see screenshot)');
    }
  }

  printBlock('TASK-08 — summary', [
    'This test observed the UI copy and flow only — a human should judge whether',
    'the current messaging already reads as "assistance" (item b in the action',
    'required) or still implies fully automatic grading, and whether any',
    'confidence signal exists (item a). See the printed copy above and the',
    'screenshots in test-results/task08-*.png.',
  ]);
});
