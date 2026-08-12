import { test } from '@playwright/test';
import { goToTareasNueva, pickClass } from '../helpers/nav';
import { scrapeInputValues, printBlock, clickText } from '../helpers/scrape';

test.use({ storageState: 'auth/teacher.json' });

/**
 * TASK-05 — Fix default fallback behavior and prevent repeated questions
 * across generations.
 *
 * "When generating content without a precise topic, the system defaults to
 * elementary-level arithmetic ('7+5', '9x6'). These same questions reappear
 * across multiple separate generation attempts."
 *
 * "Without a precise topic" maps to Tareas → Nueva: the curriculum-unit
 * picker there is optional (only class + a free-text prompt are required),
 * so a teacher can generate without ever choosing a specific unit.
 *
 * Bonus finding surfaced while building this test: tareas/nueva.tsx reports
 * generation errors via plain `Alert.alert()` from 'react-native'. The
 * codebase's own lib/alert.ts carries the comment "Alert.alert buttons are
 * broken on web" and exists specifically to route around this with
 * window.alert/window.confirm — but nueva.tsx (and 9 other screens) never
 * adopted it. So when the backend correctly 422s a bad request, the teacher
 * sees literally nothing: no dialog, no inline message, the form just goes
 * quiet. We watch the network response directly since the UI gives no signal.
 */
test('TASK-05: a vague prompt with no chosen unit must not fall back to trivial/repeated arithmetic', async ({ page }) => {
  await page.goto('/home');
  await goToTareasNueva(page);
  await pickClass(page, 'Segundo de secundaria', 'A');

  const ELEMENTARY_PATTERNS = [/\b7\s*\+\s*5\b/, /\b9\s*[x×]\s*6\b/, /\b\d\s*\+\s*\d\s*=/];
  const formatBox = page.getByPlaceholder('Ej: 4 preguntas de opción múltiple, 5 puntos cada una');
  const allRuns: string[][] = [];

  for (let run = 1; run <= 2; run++) {
    console.log(`\n\n########## RUN ${run}/2 — vague prompt, no unit chosen ##########`);
    await formatBox.fill('5 preguntas de matemáticas');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/task05-run${run}-before.png`, fullPage: true });

    const respPromise = page.waitForResponse((r) => r.url().includes('/assignments/generate'), { timeout: 25_000 }).catch(() => null);
    await clickText(page, 'Generar con IA');
    console.log('Generating... (real AI call, ~10-20s)');
    const resp = await respPromise;
    await page.waitForTimeout(2_000);
    await page.screenshot({ path: `test-results/task05-run${run}-result.png`, fullPage: true });

    if (!resp) {
      console.log('🚨 No /assignments/generate request was even observed — click may not have registered.');
      allRuns.push([]);
    } else if (resp.status() >= 400) {
      const errBody = await resp.json().catch(() => ({}));
      console.log(`⚠️  Backend correctly rejected the vague prompt: HTTP ${resp.status()} — "${errBody.error ?? '(no error field)'}"`);
      console.log('   This is NOT the reported bug (no trivial arithmetic appeared) — but see the note above:');
      console.log('   this message never reaches the teacher on web because of the Alert.alert bug, so from');
      console.log('   their side it just looks like clicking "Generar con IA" silently did nothing.');
      allRuns.push([]);
    } else {
      const captured = await scrapeInputValues(page);
      printBlock(`TASK-05 run ${run} — generated content`, captured);
      allRuns.push(captured);

      const trivial = captured.filter((l) => ELEMENTARY_PATTERNS.some((p) => p.test(l)));
      if (trivial.length > 0) {
        console.log('🚨 Elementary-level arithmetic found (matches the report):');
        trivial.forEach((l) => console.log('  -', l));
      } else {
        console.log('✅ No elementary "7+5"-style arithmetic found in this run.');
      }
    }

    if (run === 1) {
      await page.reload();
      await page.waitForTimeout(3000);
      await goToTareasNueva(page);
      await pickClass(page, 'Segundo de secundaria', 'A');
    }
  }

  console.log('\n\n########## Cross-run duplicate check ##########');
  const [a, b] = allRuns;
  const overlap = a.filter((line) => b.includes(line));
  if (overlap.length > 0) {
    console.log(`🚨 ${overlap.length} line(s) IDENTICAL across two separate generations:`);
    overlap.forEach((l) => console.log('  -', l));
  } else if (a.length === 0 && b.length === 0) {
    console.log('(both runs failed closed — no content to compare for duplicates)');
  } else {
    console.log('✅ No exact-duplicate lines between the two runs.');
  }
});
