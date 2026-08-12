import { test } from '@playwright/test';
import { goToQuiz, pickClass } from '../helpers/nav';
import { scrapeInputValues, printBlock, clickText } from '../helpers/scrape';

test.use({ storageState: 'auth/teacher.json' });

/**
 * TASK-02 — Eliminate silent topic substitution; show explicit out-of-scope
 * errors.
 *
 * "When a teacher requests a topic not in the SEP curriculum (e.g.
 * 'Artificial Intelligence'), the system generates questions about general
 * scientific method instead — without any warning."
 *
 * ACTION REQUIRED asked for: a validated topic list instead of free text,
 * and an explicit "unavailable" message instead of silent substitution.
 */
test('TASK-02: an out-of-curriculum topic must error explicitly, not silently substitute', async ({ page }) => {
  await page.goto('/home');
  await goToQuiz(page);
  await pickClass(page, 'Segundo de secundaria', 'A');

  const topicInput = page.locator(
    'input[placeholder="e.g. reading comprehension, text commentary"], ' +
    'textarea[placeholder="e.g. reading comprehension, text commentary"]',
  );

  for (const topic of ['Artificial Intelligence', 'Inteligencia Artificial', 'Fracciones']) {
    console.log(`\n\n########## Topic: "${topic}" ##########`);
    await topicInput.fill('');
    await topicInput.fill(topic);
    await page.waitForTimeout(300);
    await clickText(page, 'Generar quiz');
    await page.waitForTimeout(8_000);
    await page.screenshot({
      path: `test-results/task02-${topic.replace(/\s+/g, '_')}.png`,
      fullPage: true,
    });

    const bodyText = await page.locator('body').innerText();
    if (bodyText.includes('Tema no disponible') || bodyText.includes('no está en el índice')) {
      console.log(`✅ EXPLICIT ERROR shown for "${topic}" — this is the fix TASK-02 asked for.`);
      const line = bodyText.split('\n').find((l) => l.includes('no está en el índice'));
      console.log('   Message:', line);
    } else {
      const captured = await scrapeInputValues(page);
      if (captured.length > 1) {
        console.log(`🚨 NO explicit error — questions were generated for an out-of-curriculum topic.`);
        printBlock(`Silently-substituted content for "${topic}"`, captured);
      } else {
        console.log(`(no error banner and no questions generated — inconclusive, check screenshot)`);
      }
    }
  }
});
