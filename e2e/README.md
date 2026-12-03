# Real-provider diagnostic suite (manual)

**Run by hand, not in CI.** Diagnostic tests for the 8 tasks in the CTO review (June 2026). They
drive the **real running web app** (backend on :3001, `web/` dev server on :3002, both already
running) through **real UI clicks**, with **real AI generation calls**: nothing is mocked. Run
headed so you can watch each one.

For the deterministic suites that run in CI (mock data or a disposable backend, stubbed AI), see
`web/e2e` and `web/e2e-mvp`, and run `npm run e2e` / `npm run e2e:mvp` in `web/`.

## Setup (already done once, but for reference)

```bash
bun install
bunx playwright install chromium
cp .env.example .env   # fill in E2E_TEACHER_EMAIL/PASSWORD and E2E_STUDENT_EMAIL/PASSWORD
cd ../web && npm run dev   # in another terminal, with the backend running on :3001
```

Credentials live in `.env` (gitignored), never in the test code — this suite
logs into a real account in the real database, so nothing gets hardcoded here.
`E2E_BASE_URL` (default `http://localhost:3002`) and `E2E_API_URL` (default
`http://localhost:3001`) point it at other environments.

## Running

```bash
bun run task01   # cross-subject contamination
bun run task02   # silent topic substitution
bun run task03   # intra-subject topic drift
bun run task04   # numerical exercises for math
bun run task05   # default fallback + duplicate questions
bun run task06   # page-refresh-between-generations friction
bun run task07   # full teacher -> student -> grade loop
bun run task08   # photo/document batch-grading flow

bun run test:headed   # all 8, one after another
bun run report         # open the last HTML report (screenshots, video, traces)
```

Each test prints a running commentary to the terminal — read it alongside
watching the browser. Screenshots for every key step land in `test-results/`.

## Selectors

Helpers use roles and labels (`getByRole`, `getByLabel`) plus the kept
`data-testid`s on the login form. The web app has real, role-prefixed routes
and keeps the session across a hard refresh, so helpers navigate by URL
(`/docente/quizzes/nuevo`, `/estudiante/trabajo`, …). The Expo-era workarounds
(clicking `.last()` to skip React Native Web's hidden text clones, and never
reloading mid-session) are gone.

The Expo quiz screen's suggested-topic chips are the curriculum unit picker in
`web/`; `pickUnit()` searches for the unit and selects it.

## Why login only happens once

The backend rate-limits failed `/api/auth/login` attempts to 10 per email and 100
in total per IP every 15 minutes (see backend/README.md, Rate limits).
`global-setup.ts` logs in once per role and saves the session to `auth/*.json`
(gitignored — real tokens); every spec reuses it via
`test.use({ storageState: 'auth/teacher.json' })`. It reuses a saved session
if it's under 20 minutes old instead of logging in again on every run.

## Findings summary (last full run, against the Expo app, June 2026)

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

### The one finding bigger than any single task (fixed in `web/`)

`web/` has no `Alert.alert`: errors show as toasts or inline alerts and
confirmations use an in-app dialog (`useToast`, `useConfirm`). The original
finding is kept below for the record.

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
