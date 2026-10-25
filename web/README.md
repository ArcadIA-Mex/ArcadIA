# ArcadIA web

Browser app for ArcadIA: React DOM + TypeScript, built with [Rsbuild](https://rsbuild.rs) and
served by a Cloudflare Worker that server-renders the public homepage. It is the web
replacement for the Expo app (`../expo`), which stays in production until this one is promoted.

The screens follow the latest frames on the **Arcadia design systems** page of the
[ArcadIA Figma board](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=313-2).
This app started as Sean's `web-v2/` (branch `feat/web-v2`) and replaced the earlier `web/` in
October 2026. The older app's project setup, worker, mocks, tests and remaining screens were
moved into it. [`HANDOFF.md`](HANDOFF.md) is Sean's design and backend handoff from that branch.

Live API builds show what the backend supports today. Mock and demo builds keep the later
prototypes. Production builds require `PUBLIC_API_URL`.

Related docs in this folder:

- [`HANDOFF.md`](HANDOFF.md): Figma frame references, Google login, upload assignments and the
  backend contracts behind the teacher screens.
- [`API_PROPOSALS.md`](API_PROPOSALS.md): endpoints the screens need that the backend does not
  have yet.
- [`LAUNCH_CHECKLIST.md`](LAUNCH_CHECKLIST.md): pilot blockers outside the frontend.
- [`DEMO.md`](DEMO.md): the Demo Day build.
- [`src/assets/README.md`](src/assets/README.md): which Figma node each image comes from.

## Setup

Requires Node 22.12+.

```bash
cd web
npm ci
npm run dev        # against the backend at PUBLIC_API_URL (default http://localhost:3001)
npm run dev:mock   # no backend needed: the API is served by MSW mocks
npm run dev:demo   # Demo Day: mocks, every feature on, data kept across reloads, demo logins
```

The dev server runs on port **3002** (override with `PORT`). The backend only allows
`localhost:3000` by default, so start it with `ALLOWED_ORIGINS=http://localhost:3002`
(see [`HANDOFF.md`](HANDOFF.md#backend)).

### Demo logins (`dev:mock`, `dev:demo`)

Password `arcadia123` for all of them. Registration accepts the invite code `ARC-DEMO2026`.
Demo builds also show one-click buttons for these on the login page.

| Email | Role | Notes |
|---|---|---|
| `estudiante@demo.mx` | Student | 2° de secundaria, group B; has pending work and a quiz |
| `estudiante.nuevo@demo.mx` | Student | Has not acknowledged the privacy notice, so it shows on login |
| `docente@demo.mx` | Teacher | Two classes, assignments with submissions to review |
| `admin@demo.mx` | Admin | Also ArcadIA platform staff (textbook review queue) |

The mock data lives in the browser's memory (`src/mocks/db.ts`, `src/mocks/pilot.ts`), so a
full page reload resets it. Google sign-in reports itself unavailable in mock builds.

### Environment

| Variable | Purpose |
|---|---|
| `PUBLIC_API_URL` | Backend API origin. Defaults to `http://localhost:3001`. |
| `PUBLIC_API_MOCKS` | `1` serves the API from `src/mocks` instead of a backend. Leave unset in production builds. |
| `PUBLIC_DEMO` | `1` with `PUBLIC_API_MOCKS=1`: Demo Day build (every feature on, data kept, demo logins). |
| `PUBLIC_ERROR_ENDPOINT` | Optional. Receives browser error reports (no student content). |
| `PUBLIC_RELEASE` | Optional. Release id attached to error reports, e.g. the git SHA. |
| `PUBLIC_CONTACT_EMAIL` | Optional. Shown as a `mailto:` link when the `/contacto` form cannot send. |
| `PORT` | Dev server port. Defaults to `3002`. |

Google login is configured only on the backend (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`GOOGLE_REDIRECT_URI`, `GOOGLE_FRONTEND_ORIGIN`). No provider secrets belong in the frontend.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `dev:mock` | Dev server with hot reload and SPA fallback for deep links |
| `npm run dev:demo` / `build:demo` | Demo Day build on mocks with every feature on ([`DEMO.md`](DEMO.md)) |
| `npm run build` | Production build: the app into `dist/client`, the Worker into `dist/worker` |
| `npm run preview` | Serve the client build (no Worker) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm test` | Unit and integration tests (Vitest + jsdom + Testing Library) |
| `npm run e2e` | Smoke, accessibility and responsive tests in Chromium (see below) |
| `npm run e2e:mvp` | Classroom workflow against a disposable real backend (Bun required, AI stubbed) |
| `npm run e2e:headed` | The same, desktop only, with a visible browser |
| `npm run e2e:report` | Open the last Playwright HTML report |
| `npm run preview:worker` | Build, then run the Worker locally with `wrangler dev` (SSR homepage + assets) |
| `npm run check:worker` | `wrangler deploy --dry-run`: bundles the Worker without deploying |
| `npm run deploy:staging` | Build and deploy to the `arcadia-demo` Worker |
| `npm run deploy:production` | Build and deploy to the `arcadia-web-production` Worker |

CI (`.github/workflows/ci.yml`) runs typecheck, lint, unit tests and the build (`web` job), and
both Playwright suites (`web-e2e` job) on every pull request. Both are required by `CI required`.

## Cloudflare Worker and deploys

The dedicated `arcadia-demo` Worker serves the staging demo. Cloudflare Builds tracks
`staging` with root directory `/web`, build command `npm ci && npm run build`, and deploy
command `npx wrangler deploy`; pull request branches get previews through `wrangler preview`
(the `previews` block in `wrangler.jsonc`). Set `PUBLIC_API_URL` to the staging backend, with
`PUBLIC_API_MOCKS=0` and `PUBLIC_DEMO=0`, and allow the preview origin on the backend
(exact scheme, host and port, no trailing slash).

`src/worker/index.tsx` is built as an ES module Worker next to the static app:

- `/` and `/index.html` run the Worker first: it renders the homepage with `react-dom/server`
  and adds the title, description, Open Graph and Twitter tags. Cached 5 minutes in browsers
  and 10 at the edge. The browser then renders the app over it (no hydration).
- Every other path is a static asset or the SPA shell (`not_found_handling:
  single-page-application`), so deep links work.
- `robots.txt` disallows the app routes; `sitemap.xml` lists the public pages.

## Feature flags and live-build gaps

`GET /api/school/features` returns `on | soon | off` per key in `FeatureKey`
(`src/api/proposed.ts`). Flagged routes use `gatedPage()` in `src/app/*Routes.ts(x)`: `soon`
shows the Próximamente page with a "Me interesa" button, `off` is a 404, `on` loads the screen.
Live builds always use `DEFAULT_FEATURES`.

| Key | Screen | Pilot default |
|---|---|---|
| `materials` | `/docente/materiales` | soon |
| `slides` | `/docente/presentaciones`, `/docente/presentaciones/:id` | soon |
| `lessons` | `/docente/lecciones`, `/docente/lecciones/:id` | soon |
| `topics` | `/docente/preguntas` | soon |
| `trends` | `/docente/tendencias` | soon |
| `learning_insights` | `/admin/aprendizaje` | soon |
| `agent_evalua` | Evalúa card on `/estudiante/agentes` | soon |

Screens whose endpoints the backend does not have yet show "Disponible en una próxima etapa"
(`features/mvp/DeferredPage`) in live builds: batch grading (`/docente/tareas/:id/lote`, which
needs `/batch-documents`; the backend's `/bulk-grade` is a different contract) and textbook
requests (`/admin/libros`, `/admin/libros/revision`).

## Routes

Routes are prefixed by role, so a refresh or a shared link lands on the same screen.
`src/app/legacyRoutes.test.tsx` checks that every URL the earlier `web/` served still reaches a
real screen.

| Path | Screen |
|---|---|
| `/` | Public homepage (server-rendered by the Worker) |
| `/secundaria`, `/preparatoria`, `/precios`, `/contacto`, `/contacto?tipo=escuela` | Public pages and school intake |
| `/privacidad`, `/terminos` | Legal pages (drafts) |
| `/ingresar`, `/ingresar/google`, `/registro` | Login (password or Google) and invite-code registration |
| `/estudiante` | Dashboard with the AI assistant |
| `/estudiante/notas`, `/estudiante/materias/:subject` | Mis materias and a subject's unit index |
| `/estudiante/explorar/libro/:book`, `…/unidad/:unitId` | Book index; unit reader with the book page reader and AI panel |
| `/estudiante/explorar`, `…/materia/:subject` | Redirect to Mis materias and the subject page |
| `/estudiante/agentes`, `/estudiante/agentes/:agent` | The agents (Evalúa flagged) |
| `/estudiante/trabajo`, `…/tarea/:id`, `…/quiz/:id` | Work list, assignment hand-in (including file uploads), quiz |
| `/estudiante/perfil` | Schedule and question history |
| `/docente` | Dashboard |
| `/docente/recursos`, `/docente/actividades/nueva`, `/docente/calificar` | Resources, new activity, assessments |
| `/docente/clases/…`, `/docente/alumnos/:id` | Classes, live session, student detail |
| `/docente/tareas`, `/nueva`, `/:id`, `/:id/lote` | Assignments, creation (rubric, answer keys), review, batch grading |
| `/docente/quizzes`, `/nuevo`, `/:id` | Quizzes |
| `/docente/notas`, `/monitor`, `/conceptos`, `/exportar` | Notes, monitor, key concepts, exam export |
| `/docente/limites` | Redirects to the dashboard (limits are an admin page now) |
| `/admin` | Dashboard (Figma 358:1329) |
| `/admin/usuarios`, `/admin/consentimiento` | Users and the printable consent form |
| `/admin/clases`, `/admin/clases/:id` | Classes |
| `/admin/limites`, `/admin/analitica`, `/admin/libros`, `/admin/libros/revision` | AI limits, analytics, textbook requests |
| `/admin/aprendizaje` | Flagged |
| `/<rol>/cuenta` | Account: profile, language, password, log out |

## Tests

- **Unit and integration** (`npm test`): most suites stub `fetch` per test (`src/app/*.test.tsx`);
  `src/api/client.test.ts` uses the MSW server.
- **Smoke, accessibility and responsive** (`npm run e2e`, in `e2e/`): Playwright starts
  `npm run dev:mock` on port 4310 (override with `E2E_PORT`). `desktop` (1440 px) runs
  everything; `mobile` (375 px) runs the auth, public and accessibility specs.
  - `auth.spec.ts`: login per role, deep links, cross-role URLs blocked.
  - `grading-loop.spec.ts`: publish → submit → review the AI draft → release → student sees the grade.
  - `quiz.spec.ts`: quiz generation and publishing; a student attempt.
  - `pilot.spec.ts`: a Próximamente resource, roster import dry run, password reset, privacy notice.
  - `a11y.spec.ts`: axe (WCAG 2.1 AA, serious and critical fail) plus a no-horizontal-scroll check.

  First run: `npx playwright install chromium`.
- **Real backend** (`npm run e2e:mvp`, in `e2e-mvp/`): starts `backend/tests/mvp-server.ts`.

## Layout

```
src/
  api/        HTTP client, token store, typed endpoints, proposed endpoints (proposed.ts)
  app/        Entry, App routes, teacher/student/admin route files, system pages
  assets/     Figma exports (site/, figma/, teacher/) and the favicon
  auth/       AuthProvider, role guards, role helpers
  features/   Screens by area (teacher, work, explore, agents, admin, assignments, site, …)
  flags/      Feature flags: useFeature, FeatureGate, ComingSoonPage
  i18n/       es (default) + en dictionaries, v2.ts and messages/ for screen copy
  lib/        Small helpers (CSV, downloads, time, monitoring)
  mocks/      MSW handlers and demo data (dev:mock, dev:demo, one unit suite)
  styles/     Design tokens (tokens.css) and global styles
  ui/         Shared components
  worker/     Cloudflare Worker (SSR homepage)
e2e/, e2e-mvp/  Playwright suites
```

`temp/` is Git-ignored: Sean's planning documents, reference assets and the local design gallery
(`/dev/ui`, `/dev/tokens` when `temp/preview/` exists). Production builds never include it.

## Conventions

- **Styling:** CSS Modules plus the variables in `src/styles/tokens.css` (Figma color guide
  313:350, type guide 313:462). Prefer tokens over hard-coded colors; the muted grey `#6b7280`
  hard-coded in several modules fails contrast on tinted cards and is the remaining a11y issue.
- **Frames:** teacher and admin pages use `TeacherFrame` (hero plus cream card); student pages
  outside the Figma dashboards use `StudentFrame`.
- **Feedback:** `useToast()` and `useConfirm()`, never `window.alert` or `confirm`.
- **Text:** every user-facing string goes through `t('key')` (Spanish first, English in `en.ts`).
- **Server data:** TanStack Query; every screen handles loading, empty and error states.
- **New endpoints:** add the wrapper to `src/api/proposed.ts`, a mock in `src/mocks/handlers/`,
  and an entry in `API_PROPOSALS.md`.
- **Test IDs:** keep `login-email`, `login-password`, `login-submit`.
