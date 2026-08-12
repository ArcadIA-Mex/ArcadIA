import { test } from '@playwright/test';
import { goToQuiz, pickClass } from '../helpers/nav';
import { scrapeInputValues, printBlock, clickText } from '../helpers/scrape';

test.use({ storageState: 'auth/teacher.json' });

/**
 * TASK-01 — Fix cross-subject content contamination.
 *
 * "When generating an exam for Math (Fractions), the system produces
 * questions from a different loaded subject (Spanish)."
 *
 * Note on scope: this school's data has no grade 10-12 "Matemáticas" class
 * (that subject only has book content for preparatoria). For secundaria
 * (grades 6-8), SEP itself bundles math into "Saberes y Pensamiento
 * Científico" alongside physics/biology/chemistry — there is no separate
 * "Matemáticas" book to retrieve from. So the realistic version of this test
 * is: does a math-adjacent topic inside that bundled subject ever pull in
 * off-topic content from a genuinely different discipline (biology, ethics,
 * language arts)? We also separately confirm what happens with a class
 * literally named "Matemáticas" (see the logged section below) — that class
 * has zero matching book content for its grade, a related but distinct bug.
 */
test('TASK-01: math-topic generation stays on-subject, repeated 3x', async ({ page }) => {
  await page.goto('/home');
  await goToQuiz(page);
  await pickClass(page, 'Segundo de secundaria', 'A'); // Saberes y Pensamiento Científico, 7/A

  const OFF_TOPIC_MARKERS = [
    'literatura', 'poema', 'gramática', 'ortografía', 'verbo', 'sustantivo',
    'sociedad', 'cultura', 'gobierno', 'constitución', 'leyenda', 'novela',
    'erudito', 'conocimiento sabio', 'colonial', 'independencia',
  ];

  for (let run = 1; run <= 3; run++) {
    console.log(`\n\n########## RUN ${run}/3 ##########`);
    // Use a real curriculum topic (math/geometry) via the suggested chips —
    // free text for an unlisted topic correctly 422s (see TASK-02), so we
    // pick a topic that's actually indexed for this book to test retrieval,
    // not the already-working rejection path.
    await clickText(page, 'Construcción a escala de triángulos, cuadriláteros y polígonos regulares o irregulares');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/task01-run${run}-before.png`, fullPage: true });

    await clickText(page, 'Generar quiz');
    console.log('Generating... (real AI call, ~10-20s)');
    await page.waitForTimeout(18_000);
    await page.screenshot({ path: `test-results/task01-run${run}-result.png`, fullPage: true });

    const captured = await scrapeInputValues(page);
    printBlock(`TASK-01 run ${run} — generated content`, captured);

    const flagged = captured.filter((line) =>
      OFF_TOPIC_MARKERS.some((marker) => line.toLowerCase().includes(marker)),
    );
    if (flagged.length > 0) {
      console.log('\n🚨 POSSIBLE CROSS-SUBJECT CONTAMINATION — lines matching an off-topic marker:');
      flagged.forEach((l) => console.log('  -', l));
    } else {
      console.log('\n✅ No off-topic subject markers found in this run.');
    }

    // Reset for the next run without a page reload — also doubles as an
    // early look at TASK-06 (does the UI allow generating again cleanly?).
    await clickText(page, 'Crear otro quiz').catch(() => console.log('(no "Crear otro quiz" reset button found — see TASK-06)'));
    await page.waitForTimeout(1000);
  }

  console.log('\n\n########## Related finding: a class literally named "Matemáticas" ##########');
  await clickText(page, 'Segundo de secundaria');
  await page.waitForTimeout(400);
  await clickText(page, 'B');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'test-results/task01-matematicas-class.png', fullPage: true });
  const bodyText = await page.locator('body').innerText();
  if (bodyText.includes('No hay libro cargado')) {
    console.log('CONFIRMED: the "Matemáticas" class (grade 7/B) has zero indexed book content.');
    console.log('This is a related but distinct bug from contamination — a teacher who names a class');
    console.log('"Matemáticas" for secundaria hits a dead end, because SEP\'s actual books bundle math');
    console.log('under "Saberes y Pensamiento Científico" for these grades. See screenshot.');
  } else {
    console.log('The "Matemáticas" class now has book content — re-check screenshot for details.');
  }
});
