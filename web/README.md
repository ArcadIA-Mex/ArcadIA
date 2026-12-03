# ArcadIA web

Browser app for ArcadIA: React 19 + TypeScript, built with [Rsbuild](https://rsbuild.rs) and
served by a Cloudflare Worker that server-renders the public homepage. It replaced the original
Expo app, which now lives only on the `main` branch.

The screens follow the latest frames on the **Arcadia design systems** page of the
[ArcadIA Figma board](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=313-2).
This app started as Sean's `web-v2/` and replaced the earlier `web/` in October 2026. Production
builds require `PUBLIC_API_URL`.

Related docs:

- [`DEMO.md`](DEMO.md): running a demo on mock data.
- [`../docs/ROADMAP.md`](../docs/ROADMAP.md) and [`../docs/API_PROPOSALS.md`](../docs/API_PROPOSALS.md): planned features and their endpoint contracts.
- [`../docs/LAUNCH_CHECKLIST.md`](../docs/LAUNCH_CHECKLIST.md): pilot blockers outside the frontend.
- [`src/assets/README.md`](src/assets/README.md): which Figma node each image comes from.

## Setup

Requires Node 22.12+.

```bash
cd web
npm ci
npm run dev        # against the backend at PUBLIC_API_URL (default http://localhost:3001)
npm run dev:mock   # no backend needed: the API is served by MSW mocks
npm run dev:demo   # demo: mocks, data kept across reloads, demo account buttons
```

The dev server runs on port **3002** (override with `PORT`), which the backend allows by default.

### Demo logins (`dev:mock`, `dev:demo`)

Password `arcadia123` for all of them. Registration accepts the invite code `ARC-DEMO2026`.
Demo builds also show buttons on the login page that fill these in.

| Email | Role | Notes |
|---|---|---|
| `estudiante@demo.mx` | Student | 2° de secundaria, group B; has pending work and a quiz |
| `estudiante.nuevo@demo.mx` | Student | Has not acknowledged the privacy notice, so it shows on login |
| `docente@demo.mx` | Teacher | Two classes, assignments with submissions to review |
| `admin@demo.mx` | Admin | One school with three classes |

The mock data lives in the browser's memory (`src/mocks/db.ts`), so a full page reload resets it
(the demo build keeps it in local storage instead). Google sign-in reports itself unavailable in
mock builds.

### Environment

| Variable | Purpose |
|---|---|
| `PUBLIC_API_URL` | Backend API origin. Defaults to `http://localhost:3001`. |
| `PUBLIC_API_MOCKS` | `1` serves the API from `src/mocks` instead of a backend. Leave unset in production builds. |
| `PUBLIC_DEMO` | `1` with `PUBLIC_API_MOCKS=1`: demo build (data kept across reloads, demo account buttons). |
| `PUBLIC_ERROR_ENDPOINT` | Optional. Receives browser error reports (no student content): uncaught errors, crashed screens (`source: route`), 5xx responses that never reached the backend (no `X-Request-Id` echoed, such as Render's proxy during a deploy; one per status code every 5 minutes), and at most one timeout and one offline failure every 5 minutes (`source: api`). A 5xx the backend produced is not reported: its log already has it under the same id. API reports carry `requestId` and `endpoint` (no query string) to match backend logs. |
| `PUBLIC_RELEASE` | Optional. Release id attached to error reports, e.g. the git SHA. |
| `PUBLIC_CONTACT_EMAIL` | Optional. Shown as a `mailto:` link when the `/contacto` form cannot send. |
| `PORT` | Dev server port. Defaults to `3002`. |

Google login is configured only on the backend (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`GOOGLE_REDIRECT_URI`, `GOOGLE_FRONTEND_ORIGIN`). No provider secrets belong in the frontend.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `dev:mock` | Dev server with hot reload and SPA fallback for deep links |
| `npm run dev:demo` / `build:demo` | Demo build on mocks ([`DEMO.md`](DEMO.md)) |
| `npm run build` | Production build: the app into `dist/client`, the Worker into `dist/worker` |
| `npm run preview` | Serve the client build (no Worker) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint, then `scripts/check-css-tokens.mjs` (no raw hex colors or font sizes in CSS) |
| `npm test` | Unit and integration tests (Vitest + jsdom + Testing Library) |
| `npm run e2e` | Smoke, accessibility and responsive tests in Chromium (see below) |
| `npm run e2e:mvp` | Classroom workflow against a disposable real backend (Bun required, AI stubbed) |
| `npm run e2e:visual:docker` | Screenshot checks for seven main screens, in the CI Playwright image (Docker) |
| `npm run e2e:visual:update` | Rewrite those screenshot baselines after an intended visual change |
| `npm run e2e:headed` | The same, desktop only, with a visible browser |
| `npm run e2e:report` | Open the last Playwright HTML report |
| `npm run preview:worker` | Build, then run the Worker locally with `wrangler dev` (SSR homepage + assets) |
| `npm run check:worker` | `wrangler deploy --dry-run`: bundles the Worker without deploying |
| `npm run deploy:staging` | Build and deploy to the `arcadia-demo` Worker |
| `npm run deploy:production` | Build and deploy to the `arcadia-web-production` Worker |

CI (`.github/workflows/ci.yml`) runs typecheck, lint, unit tests and the build (`web` job), and
both Playwright suites (`web-e2e` job) and the screenshot checks (`web-visual` job) on every pull
request. All of them are required by `CI required`.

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

## Mock and live builds

Every build runs the same screens. Live builds (`PUBLIC_API_MOCKS` unset) call the backend at
`PUBLIC_API_URL`; mock builds (`dev:mock`, `dev:demo`, the e2e suite) answer the same requests
from the MSW handlers in `src/mocks/handlers/`, which only mock endpoints the app calls.
Features the backend doesn't support yet aren't in the app; they're listed in
[`../docs/ROADMAP.md`](../docs/ROADMAP.md).

## Routes

Routes are prefixed by role, so a refresh or a shared link lands on the same screen.
Pages load on first visit (`src/app/lazyPage.ts`), except the dashboards and public pages.
`src/app/legacyRoutes.test.tsx` checks that every URL the earlier `web/` served still reaches a
real screen, and that URLs for roadmap features show the 404 page.

| Path | Screen |
|---|---|
| `/` | Public homepage (server-rendered by the Worker) |
| `/secundaria`, `/preparatoria`, `/precios`, `/contacto`, `/contacto?tipo=escuela` | Public pages and school intake |
| `/privacidad`, `/terminos` | Legal pages (drafts) |
| `/ingresar`, `/ingresar/google`, `/registro` | Login (password or Google) and invite-code registration |
| `/estudiante` | Dashboard: Para hoy, continue reading, Mi progreso, subjects |
| `/estudiante/notas`, `/estudiante/materias/:subject`, `…/seccion/:sectionId` | Mis materias, a subject's unit index, the textbook section reader |
| `/estudiante/explorar/libro/:book`, `…/unidad/:unitId` | Book index; unit reader with the book page reader and AI panel |
| `/estudiante/explorar`, `…/materia/:subject` | Redirect to Mis materias and the subject page |
| `/estudiante/agentes`, `/estudiante/agentes/:agent` | AI chat with the five assistants |
| `/estudiante/trabajo`, `…/tarea/:id`, `…/quiz/:id` | Work list, assignment hand-in (including file uploads), quiz |
| `/estudiante/perfil` | Schedule and question history |
| `/docente/calendario` | Weekly class/deadline agenda and all-date pending review queue ([details](../docs/TEACHER_CALENDAR.md)) |
| `/docente` | Dashboard: needs your attention, upcoming work, classes |
| `/docente/recursos`, `/docente/ia`, `/docente/actividades/nueva`, `/docente/calificar` | Resources, AI assistant, new activity, assessments |
| `/docente/clases/…`, `/docente/alumnos/:id` | Classes (with the student spotlight), live session, student detail |
| `/docente/tareas`, `/nueva`, `/:id` | Assignments, the 3-step creation wizard, review and release |
| `/docente/quizzes`, `/nuevo`, `/:id` | Quizzes |
| `/docente/notas`, `/monitor`, `/tendencias`, `/preguntas`, `/conceptos`, `/exportar` | Notes, monitor, trends, student questions, key concepts, exam export |
| `/docente/limites` | Redirects to the dashboard (limits are an admin page now) |
| `/admin` | Dashboard with the school setup checklist (Figma 358:1329) |
| `/admin/usuarios` | Users and invite codes |
| `/admin/clases`, `/admin/clases/:id` | Classes and timetables |
| `/admin/limites`, `/admin/analitica` | AI limits, analytics |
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
  - `accounts.spec.ts`: admin password reset, the student privacy notice.
  - `a11y.spec.ts`: axe (WCAG 2.1 AA, serious and critical fail) plus a no-horizontal-scroll check.

  First run: `npx playwright install chromium`.
- **Real backend** (`npm run e2e:mvp`, in `e2e-mvp/`): starts `backend/tests/mvp-server.ts`.
- **Screenshots** (`e2e-visual/`): the teacher home, assistant, Mis clases, quiz wizard and grading
  page, and the student home and assistant, at 1440 and 375 px, with a fixed clock. Baselines are
  Linux renders from `mcr.microsoft.com/playwright:v1.63.0-noble` (linux/amd64), the image the
  `web-visual` job runs in, so run them through Docker: `npm run e2e:visual:docker` to compare,
  `npm run e2e:visual:update` after an intended change (commit the new PNGs with it).

## Layout

```
src/
  api/        HTTP client, token store, typed endpoints, proposed endpoints (proposed.ts)
  app/        Entry, App routes, teacher/student/admin route files, system pages
  assets/     Figma exports (site/, figma/, teacher/) and the favicon
  auth/       AuthProvider, role guards, role helpers
  features/   Screens by area (teacher, work, explore, chat, admin, assignments, site, …)
  i18n/       es (default) + en dictionaries, v2.ts and messages/ for screen copy
  lib/        Small helpers (downloads, PDF export, time, monitoring)
  mocks/      MSW handlers and demo data (dev:mock, dev:demo, one unit suite)
  styles/     Design tokens (tokens.css) and global styles
  ui/         Shared components
  worker/     Cloudflare Worker (SSR homepage)
e2e/, e2e-mvp/, e2e-visual/  Playwright suites
```

## Conventions

- **Styling:** CSS Modules plus the variables in `src/styles/tokens.css` (Figma color guide
  313:350, type guide 313:462). Colors come from color tokens, font sizes from the
  `--font-size-*` scale and paddings, gaps and margins from the `--space-*` scale; `npm run lint`
  rejects raw hex colors and font sizes. Secondary text on tinted
  cards uses `--color-text-subtle` (`#606773`), which reaches WCAG AA on every card tint.
- **Frames:** teacher and admin pages use `TeacherFrame` (hero plus cream card); student pages
  outside the Figma dashboards use `StudentFrame`.
- **Feedback:** `useToast()` and `useConfirm()`, never `window.alert` or `confirm`.
- **Double clicks:** the shared `Button` ignores a click within 300 ms of its last accepted one
  (`throttleMs`, 0 turns it off), so a double click can't run an action or send a form twice. Raw
  `<button>`s and keyboard shortcuts that write data use `useThrottledCallback` from `@/ui`; give
  every way of doing one action (Enter, the send button, a suggestion) the same throttled function.
  Holding Enter on a button runs it once. The throttle belongs to the button, so give per-item
  buttons a `key` (React would otherwise reuse one and drop a quick click on the next item). In
  tests, call `passClickThrottle()` (vitest, `src/test/clickThrottle.ts`) or
  `await passClickThrottle(page)` (Playwright, `e2e/support.ts`) right before pressing the same
  control again on purpose.
- **Text:** every user-facing string goes through `t('key')` (Spanish first, English in `en.ts`).
- **Server data:** TanStack Query; every screen handles loading, empty and error states.
- **New endpoints:** add the wrapper to `src/api/endpoints.ts` (or `proposed.ts` while the backend
  catches up) and a mock in `src/mocks/handlers/` so the e2e suite can use it.
- **Test IDs:** keep `login-email`, `login-password`, `login-submit`.

Teacher feature usage: school administrators can open `/admin/uso-docente`. See [the tracking contract and retention policy](../docs/TEACHER_FEATURE_USAGE.md).
