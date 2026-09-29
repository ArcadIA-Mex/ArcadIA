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
 * This walks batch grading (Tareas → an assignment → Subir entregas en lote),
 * uploads a stand-in image (a real handwriting photo isn't available in
 * this environment — the upload/review mechanics are identical regardless
 * of file type; only OCR quality itself would differ), and reports on the
 * exact language and any confidence/review signals the UI currently shows.
 */
test('TASK-08: observe the batch photo/document grading flow and its messaging', async ({ page }) => {
  await goToCalificar(page);
  await page.screenshot({ path: 'test-results/task08-01-assignments.png', fullPage: true });

  // Batch grading hangs off each assignment: open the most recent one, then its batch page.
  await page.getByRole('table', { name: 'Tareas publicadas' }).getByRole('link').first().click();
  await clickText(page, 'Subir entregas en lote');
  await page.getByRole('heading', { name: 'Calificación en lote' }).waitFor();
  await page.screenshot({ path: 'test-results/task08-02-batch-entry.png', fullPage: true });

  const setupText = await page.locator('main').innerText();
  console.log('\n--- Copy on the batch-grading screen ---');
  console.log(setupText.slice(0, 1500));

  const mentionsPhoto = /foto|photo|fotografía|imagen|JPG|PNG/i.test(setupText);
  const mentionsAutomatic = /automátic|automatic/i.test(setupText);
  const mentionsAssistance = /borrador|revisa|revisar|propone/i.test(setupText);
  console.log(`\nMentions photo/image explicitly: ${mentionsPhoto}`);
  console.log(`Frames it as "automatic": ${mentionsAutomatic}`);
  console.log(`Frames it as assistance / requiring review: ${mentionsAssistance}`);

  // Push a stand-in file through to see the grading table and any confidence signal.
  // A 1×1 PNG: batch grading accepts PDF, JPG, PNG and DOCX only.
  const filePath = '/tmp/task08-stand-in-answer.png';
  writeFileSync(filePath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  const fileInput = page.locator('input[type="file"]');
  if (await fileInput.count() > 0) {
    await fileInput.first().setInputFiles(filePath);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'test-results/task08-03-file-added.png', fullPage: true });
    const start = page.getByRole('button', { name: /^Calificar \d+ archivos?$/ });
    if (await start.count() > 0) await start.click();
    console.log('Grading uploaded document... (~10-20s)');
    await page.waitForTimeout(15_000);
    await page.screenshot({ path: 'test-results/task08-04-graded.png', fullPage: true });
    const resultText = await page.locator('main').innerText();
    console.log('\n--- Copy after grading ---');
    console.log(resultText.slice(0, 1500));
    const hasConfidence = /confianza|confidence|difícil de leer|precisión/i.test(resultText);
    console.log(`\nShows a confidence/legibility signal for the teacher to know what to double-check: ${hasConfidence}`);
  } else {
    console.log('(no file input found on this step — see screenshot)');
  }

  printBlock('TASK-08 — summary', [
    'This test observed the UI copy and flow only — a human should judge whether',
    'the current messaging reads as "assistance" (drafts the teacher reviews) rather',
    'than fully automatic grading, and whether the legibility flag is enough of a',
    'confidence signal. See the printed copy above and test-results/task08-*.png.',
  ]);
});
