import { test } from '@playwright/test';
import { goToQuiz, pickClass } from '../helpers/nav';
import { scrapeInputValues, printBlock, clickText } from '../helpers/scrape';

test.use({ storageState: 'auth/teacher.json' });

/**
 * TASK-03 — Fix intra-subject topic drift in content retrieval.
 *
 * "With the input 'angles triangles', the system generated questions about
 * prime numbers and rational/irrational numbers mixed in with triangle
 * questions. The 'prime number' question appeared repeatedly across
 * multiple separate generations."
 *
 * This is the class where the earlier "Desigualdad del triángulo" topic
 * lives (grade 7/A, Saberes y Pensamiento Científico) — a real, indexed
 * topic, so this tests retrieval *selectivity* within a subject, not the
 * out-of-scope rejection path (that's TASK-02).
 */
test('TASK-03: a triangle-angles topic must not drift into unrelated math topics, repeated 3x', async ({ page }) => {
  await page.goto('/home');
  await goToQuiz(page);
  await pickClass(page, 'Segundo de secundaria', 'A');

  const DRIFT_MARKERS = [
    'número primo', 'prime number', 'racional', 'irracional', 'rational', 'irrational',
    'raíz cuadrada', 'square root', 'potencia', 'exponente',
  ];
  const ON_TOPIC_MARKERS = ['triáng', 'triangle', 'ángulo', 'angle'];

  for (let run = 1; run <= 3; run++) {
    console.log(`\n\n########## RUN ${run}/3 — topic: "Construcción a escala de triángulos..." ##########`);
    await clickText(page, 'Construcción a escala de triángulos, cuadriláteros y polígonos regulares o irregulares');
    await page.waitForTimeout(500);
    await clickText(page, 'Generar quiz');
    console.log('Generating... (real AI call, ~10-20s)');
    await page.waitForTimeout(18_000);
    await page.screenshot({ path: `test-results/task03-run${run}.png`, fullPage: true });

    const captured = await scrapeInputValues(page);
    printBlock(`TASK-03 run ${run} — generated content`, captured);

    const drifted = captured.filter((l) => DRIFT_MARKERS.some((m) => l.toLowerCase().includes(m)));
    const onTopic = captured.filter((l) => ON_TOPIC_MARKERS.some((m) => l.toLowerCase().includes(m)));
    console.log(`\nOn-topic (triangle/angle) lines: ${onTopic.length}`);
    if (drifted.length > 0) {
      console.log(`🚨 DRIFT — lines mentioning unrelated math topics (primes/rational numbers/etc.):`);
      drifted.forEach((l) => console.log('  -', l));
    } else {
      console.log('✅ No drift markers found in this run.');
    }

    await clickText(page, 'Crear otro quiz').catch(() => {});
    await page.waitForTimeout(1000);
  }
});
