# ArcadIA CTO task-list Playwright suite

Diagnostic tests for the 8 tasks in the CTO review (June 2026). These drive
the **real running app** (backend on :3001, frontend on :8081 — both must
already be running) through **real UI clicks**, with **real AI generation
calls** — nothing is mocked. Run headed so you can watch each one.

## Setup (already done once, but for reference)

```bash
bun install
bunx playwright install chromium
cp .env.example .env   # fill in E2E_TEACHER_EMAIL/PASSWORD and E2E_STUDENT_EMAIL/PASSWORD
```

Credentials live in `.env` (gitignored), never in the test code — this suite
logs into a real account in the real database, so nothing gets hardcoded here.

## Running

```bash
bun run task01   # cross-subject contamination
bun run task02   # silent topic substitution
bun run task03   # intra-subject topic drift
bun run task04   # numerical exercises for math
bun run task05   # default fallback + duplicate questions
bun run task06   # page-refresh-between-generations friction
bun run task07   # full teacher -> student -> grade loop
bun run task08   # photo/document bulk-grading flow

bun run test:headed   # all 8, one after another
bun run report         # open the last HTML report (screenshots, video, traces)
```

Each test prints a running commentary to the terminal — read it alongside
watching the browser. Screenshots for every key step land in `test-results/`.

## Why some clicks use `.last()` instead of `.first()`

React Native Web renders an invisible, zero-size clone of some `Text` nodes
for its own layout measurement, *before* the real interactive element in DOM
order. `getByText(...).first()` silently clicks the clone — Playwright
reports success, nothing happens on screen. `helpers/scrape.ts`'s
`clickText()` always uses `.last()` to land on the real element instead.

## Why login only happens once

The backend rate-limits `/api/auth/login` to 10 attempts / 15 min per IP.
`global-setup.ts` logs in once per role and saves the session to `auth/*.json`
(gitignored — real tokens); every spec reuses it via
`test.use({ storageState: 'auth/teacher.json' })`. It reuses a saved session
if it's under 20 minutes old instead of logging in again on every run.

## A known app quirk this suite works around

A full `page.goto()` / `page.reload()` mid-session can race the app's async
auth check and briefly bounce to the login screen even with a valid session
— this reproduces outside the test suite too (try navigating to a URL
directly, or hard-refreshing, while logged in on the web app) and may be
worth its own investigation. Every navigation in this suite is either the
very first load of a fresh, pre-authenticated context, or an in-app click —
never a reload mid-session.

## Findings summary (last full run — see terminal output / test-results/ for detail)

- **TASK-01**: 3 real generations, all on-subject (geometry), no contamination
  observed. Bonus: a class literally named "Matemáticas" (grade 7) has zero
  indexed book content — SEP bundles math into "Saberes y Pensamiento
  Científico" for secundaria, so that class is a dead end regardless of topic.
- **TASK-02**: Already fixed — an out-of-curriculum topic gets an explicit
  "Tema no disponible" error with suggested real topics, not silent
  substitution.
- **TASK-03**: No "prime numbers on a triangle exam" — but a milder version:
  a "triangle construction" topic mostly returned hexagon/pentagon perimeter
  problems, missing the construction/scale angle of the topic itself.
- **TASK-04**: Strong positive — a linear-systems topic produced fully
  operational "Resuelve/Halla/Determina" problems with real numbers.
- **TASK-05**: A vague prompt fails closed (HTTP 422) rather than falling
  back to trivial arithmetic — but see the Alert.alert finding below: the
  teacher never sees why, so it looks identical to a silent failure.
- **TASK-06**: A manual browser reload is never required, but reusing the
  same screen without clicking the app's own "Crear otro quiz" silently stops
  working — a real, narrower version of the reported friction.
- **TASK-07**: All 8 stages pass. The loop is not broken at the
  student-response step, or anywhere else in the chain.
- **TASK-08**: Confirmed — no confidence/accuracy signal is shown to the
  teacher after AI grading a document.

### The one finding bigger than any single task

10 screens — including **both student submission screens**
(`trabajo/quiz/[id].tsx`, `trabajo/tarea/[id].tsx`) — call `Alert.alert()`
via the plain `react-native` import. `lib/alert.ts`'s own code comment says
*"Alert.alert buttons are broken on web"* and it exists specifically to
route around this with `window.alert`/`window.confirm` — but nueva.tsx and
9 other screens never adopted it. Any error on these screens is currently
invisible on web: no dialog, no inline message, the UI just goes quiet. This
was caught directly during TASK-05 (a real backend 422 produced zero visible
feedback) and plausibly explains a meaningful share of "the tool doesn't do
anything" across several of these tasks, including likely TASK-06.

Affected files: `app/(admin)/docentes/index.tsx`,
`app/(student)/trabajo/quiz/[id].tsx`, `app/(student)/trabajo/tarea/[id].tsx`,
`app/(teacher)/calificar/[id].tsx`, `app/(teacher)/calificar/bulk.tsx`,
`app/(teacher)/clases/nueva.tsx`, `app/(teacher)/exportar/index.tsx`,
`app/(teacher)/quiz/index.tsx`, `app/(teacher)/tareas/nueva.tsx`,
`components/ClassNotesModal.tsx`.
