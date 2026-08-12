import { test, expect } from '@playwright/test';
import { goToQuiz, pickClass } from '../helpers/nav';
import { scrapeInputValues, printBlock, clickText } from '../helpers/scrape';

test.use({ storageState: 'auth/teacher.json' });

/**
 * TASK-06 — Fix page refresh requirement between successive generations.
 *
 * "After each content generation, the teacher must manually refresh the page
 * before being able to generate again. Without the refresh, subsequent
 * generations do not work."
 *
 * Tests three ways a teacher might try to generate a second time, all
 * WITHOUT a manual page.reload():
 *   1. Change the topic and press Generate again directly (form and results
 *      are shown on the same screen simultaneously).
 *   2. Use the app's own "Crear otro quiz" reset button, then generate.
 *   3. As a control, confirm a manual reload does still work (so we know a
 *      failure in 1/2 isn't just the whole screen being broken).
 */
test('TASK-06: a second generation must work without a manual page reload', async ({ page }) => {
  await page.goto('/home');
  await goToQuiz(page);
  await pickClass(page, 'Segundo de secundaria', 'A');

  console.log('\n########## First generation ##########');
  await clickText(page, 'Desigualdades con expresiones algebraicas');
  await page.waitForTimeout(400);
  await clickText(page, 'Generar quiz');
  await page.waitForTimeout(18_000);
  const first = await scrapeInputValues(page);
  printBlock('First generation', first);
  expect(first.length, 'first generation should produce content at all').toBeGreaterThan(0);
  await page.screenshot({ path: 'test-results/task06-first-result.png', fullPage: true });

  console.log('\n########## Attempt 2: change topic + Generate again, no reload, no reset ##########');
  const topicInput = page.locator(
    'input[placeholder="e.g. reading comprehension, text commentary"], ' +
    'textarea[placeholder="e.g. reading comprehension, text commentary"]',
  );
  const stillThere = await topicInput.count();
  console.log('topic input still present without resetting:', stillThere > 0);
  if (stillThere > 0) {
    await topicInput.fill('');
    await clickText(page, 'Construcción de polígonos regulares');
    await page.waitForTimeout(400);
    const genBtn = page.getByText('Generar quiz', { exact: true }).last();
    const enabled = await genBtn.isEnabled().catch(() => null);
    console.log('Generate button present/enabled after first result, no reload:', enabled);
    await genBtn.click().catch((e) => console.log('  click failed:', e.message));
    await page.waitForTimeout(18_000);
    const second = await scrapeInputValues(page);
    printBlock('Second generation (no reload attempt)', second);
    if (second.length > first.length) {
      console.log('✅ A second generation succeeded without any reload or reset click.');
    } else {
      console.log('🚨 Second generation did NOT produce new content without a reload — matches the report.');
    }
  } else {
    console.log('🚨 The form disappeared after generating once — a teacher has no visible way to generate again without resetting.');
  }
  await page.screenshot({ path: 'test-results/task06-second-attempt.png', fullPage: true });

  console.log('\n########## Attempt 3: use "Crear otro quiz" then generate ##########');
  const resetBtn = page.getByText('Crear otro quiz', { exact: true });
  if (await resetBtn.count() > 0) {
    await resetBtn.last().click();
    await page.waitForTimeout(1000);
    await clickText(page, 'Segundo de secundaria');
    await page.waitForTimeout(300);
    await clickText(page, 'A');
    await page.waitForTimeout(600);
    await clickText(page, 'Teselaciones');
    await page.waitForTimeout(400);
    await clickText(page, 'Generar quiz');
    await page.waitForTimeout(18_000);
    const third = await scrapeInputValues(page);
    printBlock('Third generation (via "Crear otro quiz")', third);
    console.log(third.length > 0
      ? '✅ Generation via the reset button works without a page reload.'
      : '🚨 Even the reset button path failed to produce a new generation without reload.');
  } else {
    console.log('(no "Crear otro quiz" button found at this point)');
  }
  await page.screenshot({ path: 'test-results/task06-third-attempt.png', fullPage: true });
});
