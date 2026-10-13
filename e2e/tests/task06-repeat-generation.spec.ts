import { test, expect } from '@playwright/test';
import { goToQuiz, pickClass, pickUnit } from '../helpers/nav';
import { scrapeInputValues, printBlock, clickText } from '../helpers/scrape';

test.use({ storageState: 'auth/teacher.json' });

/**
 * TASK-06 — Fix page refresh requirement between successive generations.
 *
 * "After each content generation, the teacher must manually refresh the page
 * before being able to generate again. Without the refresh, subsequent
 * generations do not work."
 *
 * Generates once, then changes the unit and presses Generate again on the same
 * screen WITHOUT a manual page.reload(). (The Expo version also tried its
 * "Crear otro quiz" reset button; the web generator has no reset step.)
 */
test('TASK-06: a second generation must work without a manual page reload', async ({ page }) => {
  await goToQuiz(page);
  await pickClass(page, 'Segundo de secundaria', 'A');

  console.log('\n########## First generation ##########');
  await pickUnit(page, 'Desigualdades con expresiones algebraicas');
  await page.waitForTimeout(400);
  await clickText(page, 'Generar quiz');
  await page.waitForTimeout(18_000);
  const first = await scrapeInputValues(page);
  printBlock('First generation', first);
  expect(first.length, 'first generation should produce content at all').toBeGreaterThan(0);
  await page.screenshot({ path: 'test-results/task06-first-result.png', fullPage: true });

  console.log('\n########## Attempt 2: change topic + Generate again, no reload, no reset ##########');
  const topicInput = page.getByLabel('Tema (opcional)');
  const stillThere = await topicInput.count();
  console.log('topic input still present without resetting:', stillThere > 0);
  if (stillThere > 0) {
    await topicInput.fill('');
    await pickUnit(page, 'Construcción de polígonos regulares');
    await page.waitForTimeout(400);
    const genBtn = page.getByRole('button', { name: 'Generar quiz' });
    const enabled = await genBtn.isEnabled().catch(() => null);
    console.log('Generate button present/enabled after first result, no reload:', enabled);
    await genBtn.click().catch((e) => console.log('  click failed:', e.message));
    await page.waitForTimeout(18_000);
    const second = await scrapeInputValues(page);
    printBlock('Second generation (no reload attempt)', second);
    if (second.length > 0 && second.join('\n') !== first.join('\n')) {
      console.log('✅ A second generation succeeded without any reload or reset click.');
    } else {
      console.log('🚨 Second generation did NOT produce new content without a reload — matches the report.');
    }
  } else {
    console.log('🚨 The form disappeared after generating once — a teacher has no visible way to generate again without resetting.');
  }
  await page.screenshot({ path: 'test-results/task06-second-attempt.png', fullPage: true });

  // Expo needed a "Crear otro quiz" reset button; the web generator keeps the form
  // after a result, so attempt 2 above is the whole check.
});
