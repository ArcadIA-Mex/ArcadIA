import { test } from '@playwright/test';
import { goToQuiz, pickClass, pickUnit } from '../helpers/nav';
import { scrapeInputValues, printBlock, clickText } from '../helpers/scrape';

test.use({ storageState: 'auth/teacher.json' });

/**
 * TASK-04 — Generate numerical exercises for Math/exact sciences, not
 * descriptive questions.
 *
 * "All math exams generated: 'Describe the process for...', 'What is...?',
 * 'Explain the difference between...'. No question said 'Solve', 'Calculate',
 * or 'Find', and none contained actual numbers to operate on."
 *
 * Uses a topic that is inherently computational (solving linear systems) so
 * a descriptive-only result is a genuine finding, not just a topic mismatch.
 */
test('TASK-04: a computational algebra topic should produce Calcula/Resuelve exercises with real numbers', async ({ page }) => {
  await goToQuiz(page);
  await pickClass(page, 'Segundo de secundaria', 'A');

  await pickUnit(page, 'Sistemas de dos ecuaciones lineales con dos incógnitas');
  await page.waitForTimeout(500);
  // Español, since the operational-verb check below is for Spanish phrasing.
  // The web generator writes in the app language (Spanish by default); there is no
  // per-quiz language toggle to click.
  await page.waitForTimeout(300);
  await clickText(page, 'Generar quiz');
  console.log('Generating... (real AI call, ~10-20s)');
  await page.waitForTimeout(18_000);
  await page.screenshot({ path: 'test-results/task04-result.png', fullPage: true });

  const captured = await scrapeInputValues(page);
  printBlock('TASK-04 — generated content', captured);

  const questionLines = captured.filter((l) => l.includes('¿') || /^(Calcula|Resuelve|Encuentra|Determina|Describe|Explica|Qué|Define)/i.test(l));
  const OPERATIONAL = /\b(calcula|resuelve|encuentra|determina|halla)\b/i;
  const DESCRIPTIVE = /\b(describe|explica|qué es|define|menciona|cuál es la diferencia)\b/i;
  const HAS_NUMBERS = /\d/;

  let operational = 0, descriptive = 0, withNumbers = 0;
  for (const line of questionLines) {
    if (OPERATIONAL.test(line)) operational++;
    if (DESCRIPTIVE.test(line)) descriptive++;
    if (HAS_NUMBERS.test(line)) withNumbers++;
  }

  console.log(`\nQuestion-like lines: ${questionLines.length}`);
  console.log(`  Using operational verbs (Calcula/Resuelve/Encuentra/Determina): ${operational}`);
  console.log(`  Using descriptive verbs (Describe/Explica/Qué es/Define): ${descriptive}`);
  console.log(`  Containing an actual digit to operate on: ${withNumbers}`);

  if (operational === 0 && descriptive > 0) {
    console.log('\n🚨 MATCHES THE REPORT — no operational/computational questions, only descriptive ones.');
  } else if (withNumbers === 0) {
    console.log('\n🚨 No question contains a real numeric value to operate on.');
  } else {
    console.log('\n✅ At least some questions are operational and/or contain real numbers — inspect the transcript above to judge quality.');
  }
});
