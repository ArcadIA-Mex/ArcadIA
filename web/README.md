# ArcadIA web

Live API builds now expose the first connected MVP batch: accounts, basic class setup,
student learning, teacher visibility and teacher-reviewed assignments. Mock/demo builds
retain the later feature prototypes. See [`MVP_BATCH_1.md`](../MVP_BATCH_1.md) for scope,
verification, cleanup and release gates. Production builds require `PUBLIC_API_URL`.

Browser app for ArcadIA: React DOM + TypeScript, built with [Rsbuild](https://rsbuild.rs) and
served by a Cloudflare Worker that server-renders the public homepage. It replaces the Expo
web app (`../expo`), which stays in place until this one passes verification. See
`docs/ARCHITECTURE_DECISIONS.md` and `docs/MIGRATION_CONTRACT.md` on the
`codex/architecture-decisions` branch for the target architecture. Work is tracked in the
[frontend roadmap](https://github.com/ArcadIA-Mex/ArcadIA/issues/57).

Related docs in this folder:

- [`API_PROPOSALS.md`](API_PROPOSALS.md): every endpoint the screens need that the backend
  does not have yet, split into "needed for pilot" and "Próximamente".
- [`LAUNCH_CHECKLIST.md`](LAUNCH_CHECKLIST.md): pilot blockers outside the frontend
  (backend, legal, operations).

## Setup

Requires Node 22+.

```bash
cd web
npm install
npm run dev        # against the backend at PUBLIC_API_URL (default http://localhost:3001)
npm run dev:mock   # no backend needed: the API is served by MSW mocks
npm run dev:demo   # Demo Day: mocks, every feature on, data kept across reloads (DEMO.md)
```

### Demo logins (`dev:mock`)

Password `arcadia123` for all of them. Registration accepts the invite code `ARC-DEMO2026`.

| Email | Role | Notes |
|---|---|---|
| `estudiante@demo.mx` | Student | 2° de secundaria, group B; has pending work and a timed quiz |
| `estudiante.nuevo@demo.mx` | Student | Has not acknowledged the privacy notice, so it shows on login |
| `docente@demo.mx` | Teacher | Two classes, assignments with submissions to review |
| `admin@demo.mx` | Admin | Also ArcadIA platform staff (textbook review queue) |

The mock data lives in the browser's memory (`src/mocks/db.ts`, `src/mocks/pilot.ts`), so a
full page reload resets it. Mock responses have a small delay so loading states are visible.

### Environment

| Variable | Purpose |
|---|---|
| `PUBLIC_API_URL` | Backend API origin. Defaults to `http://localhost:3001`. |
| `PUBLIC_API_MOCKS` | `1` serves the API from `src/mocks` instead of a backend. Leave unset in production builds. |
| `PUBLIC_ERROR_ENDPOINT` | Optional. Receives browser error reports (no student content). |
| `PUBLIC_RELEASE` | Optional. Release id attached to error reports, e.g. the git SHA. |
| `PUBLIC_CONTACT_EMAIL` | Optional. Shown as a `mailto:` link when the `/contacto` form cannot send. |
| `PORT` | Dev server port. Defaults to `3000`, which the backend CORS allows; other ports need adding to the backend's `ALLOWED_ORIGINS`. |

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `dev:mock` | Dev server with hot reload and SPA fallback for deep links |
| `npm run dev:demo` / `build:demo` | Demo Day build on mocks with every feature on ([`DEMO.md`](DEMO.md)) |
| `npm run build` | Production build: the app into `dist/client`, the Worker into `dist/worker` |
| `npm run preview` | Serve the client build (no Worker) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm test` | Unit and integration tests: Vitest + jsdom + Testing Library + MSW |
| `npm run e2e` | Smoke, accessibility and responsive tests in Chromium (see below) |
| `npm run e2e:mvp` | Complete classroom workflow against a disposable real backend (Bun required, AI stubbed) |
| `npm run e2e:headed` | The same, desktop only, with a visible browser |
| `npm run e2e:report` | Open the last Playwright HTML report |
| `npm run preview:worker` | Build, then run the Worker locally with `wrangler dev` (SSR homepage + assets) |
| `npm run check:worker` | `wrangler deploy --dry-run`: bundles the Worker without deploying |
| `npm run deploy:staging` | Build and deploy to the `arcadia-demo` Worker at `demo.arcadialearning.org` |
| `npm run deploy:production` | Build and deploy to the `arcadia-web-production` Worker |

CI (`.github/workflows/ci.yml`) runs typecheck, lint, unit tests and the build (`web` job),
and both Playwright suites (`web-e2e` job) on every pull request. All are required by
`CI required`. CI's build API URL is a non-deployable placeholder; hosting needs its real URL.

## Cloudflare Worker and deploys

The dedicated `arcadia-demo` Worker is intended to serve `demo.arcadialearning.org`.
Existing `arcadia` Worker and Pages projects are managed separately. Cloudflare Builds
tracks the `staging` branch with root directory `/web`, build command
`npm ci && npm run build`, and deploy command `npx wrangler deploy`. The default
and `staging` Wrangler names both target this existing Worker. Set build variable
`PUBLIC_API_URL=https://arcadia-backend-staging.onrender.com`, with
`PUBLIC_API_MOCKS=0` and `PUBLIC_DEMO=0` for a live API demo. Cloudflare's build
API token must be valid. The Pages project is separate; this Worker config
does not verify that project's branch or backend isolation.


`src/worker/index.tsx` is built as an ES module Worker (`dist/worker/index.js`) next to the
static app (`dist/client`), configured in `wrangler.jsonc`:

- `/` and `/index.html` run the Worker first: it renders the homepage to HTML with
  `react-dom/server` and adds the title, description, Open Graph and Twitter tags. It is
  cached for 5 minutes in browsers and 10 at the edge. The browser then renders the app over
  it (no hydration).
- Every other path is a static asset or, for app routes such as `/docente/tareas`, the SPA
  shell (`not_found_handling: single-page-application`), so deep links work.
- `robots.txt` disallows the app routes; `sitemap.xml` lists the public pages.

Deploys need `wrangler login` (or `CLOUDFLARE_API_TOKEN`) and the `PUBLIC_*` variables set
for the build. Custom domains are commented out in `wrangler.jsonc` until DNS is ready.

## Feature flags

Pilot schools get a core product; other features show as **Próximamente** per school.
`GET /api/school/features` returns `on | soon | off` for each key in `FeatureKey`
(`src/api/proposed.ts`); anything without a key is core.

| Key | Screen | Pilot default |
|---|---|---|
| `materials` | `/docente/materiales` | soon |
| `lessons` | `/docente/lecciones`, `/docente/lecciones/:id` | soon |
| `topics` | `/docente/preguntas` | soon |
| `trends` | `/docente/tendencias` | soon (until audit H2 is fixed in the backend) |
| `learning_insights` | `/admin/aprendizaje` | soon |
| `agent_evalua` | Evalúa card on `/estudiante/agentes` | soon |

- `soon`: the nav item is muted with a "Próximamente" badge and sits under "Más" on mobile;
  the route shows `ComingSoonPage` with a "Me interesa" button (one interest per user).
- `off`: the nav item is hidden and the route is a 404.
- `on`: the real screen. Flagged routes use `gatedPage()` (`src/app/routes/lazy.ts`), so
  the screen's code and queries only load when the flag is `on`.
- If the flags request fails, the app uses `DEFAULT_FEATURES`. There is no flag editor in
  the app; flags are set per school on the backend.
- In tests, `enableFeatures('trends')` (from `src/test/render.tsx`) turns flags on.

To flag a new screen: add the key to `FeatureKey` and `DEFAULT_FEATURES`, route it with
`gatedPage(key, …)`, set `feature: key` on its nav item, and add copy under `soon.features`.

## Routes

Routes are prefixed by role, so a refresh or a shared link lands on the same screen. A user
who opens another role's URL is sent to their own home.

| Path | Screen |
|---|---|
| `/` | Public homepage (server-rendered by the Worker) |
| `/secundaria`, `/preparatoria`, `/precios`, `/contacto` | Public pages |
| `/privacidad`, `/terminos` | Legal pages (drafts pending legal review) |
| `/ingresar`, `/registro` | Login (with `?next=`) and invite-code registration |
| `/estudiante` | Home: usage, pending work, progress |
| `/estudiante/agentes`, `/estudiante/agentes/:agent` | The five agents (Evalúa: Próximamente) |
| `/estudiante/explorar/…` | Books and units |
| `/estudiante/trabajo`, `…/tarea/:id`, `…/quiz/:id` | Work list, assignment hand-in, timed quiz |
| `/estudiante/perfil` | Schedule and question history |
| `/docente` | Home: class activity |
| `/docente/clases/…`, `/docente/alumnos/:id` | Classes, live session, student detail |
| `/docente/tareas`, `/nueva`, `/:id`, `/:id/lote` | Assignments, generation, review, batch grading |
| `/docente/quizzes`, `/docente/quizzes/nuevo`, `/docente/quizzes/:id` | Quiz history, generator, and review of open answers |
| `/docente/notas`, `/monitor`, `/conceptos`, `/limites`, `/exportar` | Notes, live monitor, key concepts, group limits, exam export |
| `/docente/materiales`, `/presentaciones`, `/lecciones`, `/preguntas`, `/tendencias` | Flagged (see above) |
| `/admin` | Home: school analytics summary |
| `/admin/usuarios` | Users: create, import CSV, reset passwords, parental consent, invite codes |
| `/admin/consentimiento` | Printable parental consent form (pending legal review) |
| `/admin/clases`, `/admin/clases/:id` | Class manager |
| `/admin/limites`, `/admin/analitica`, `/admin/libros` | AI caps, analytics, textbook requests |
| `/admin/libros/revision` | Textbook review queue (ArcadIA staff only) |
| `/admin/aprendizaje` | Flagged (see above) |
| `/<rol>/cuenta` | Account: profile, change password, log out |
| `/dev/tokens`, `/dev/ui` | Design tokens and UI kit gallery (dev server only) |

## Tests

- **Unit and integration** (`npm test`): every screen is rendered with the real router and
  providers against the MSW mocks (`src/test/render.tsx`: `signIn`, `renderApp`,
  `enableFeatures`).
- **Smoke, accessibility and responsive** (`npm run e2e`, in `e2e/`): Playwright starts
  `npm run dev:mock` on port 4310 (override with `E2E_PORT`), so it needs no backend, database
  or AI and every run sees the same data. Two projects: `desktop` (1440 px) runs everything;
  `mobile` (375 px) runs the auth, public and accessibility specs.
  - `auth.spec.ts`: login per role, deep links, and cross-role URLs being blocked.
  - `grading-loop.spec.ts`: publish → submit → AI draft → approve and release → student sees the grade.
  - `quiz.spec.ts`: quiz generation and a timed attempt.
  - `pilot.spec.ts`: a Próximamente nav item, roster import dry run, admin password reset,
    the student privacy notice.
  - `a11y.spec.ts`: axe (WCAG 2.1 AA, serious and critical issues fail) plus a
    no-horizontal-scroll check on the main screens, the import dialog and the privacy notice.
  First run: `npx playwright install chromium`.
- **AI diagnostic suite** (`../e2e`): the CTO task scenarios against the real backend and AI,
  for a person to watch. Not part of CI.

## Layout

```
src/
  api/        HTTP client, token store, typed endpoints, proposed endpoints (proposed.ts)
  auth/       AuthProvider, role guards, role helpers
  flags/      Feature flags: useFeature, FeatureGate, ComingSoonPage
  i18n/       es (default) + en dictionaries, formatters (es-MX)
  ui/         Design tokens, global styles, UI kit components
  app/        Entry, providers, router and routes, app shell, system pages, dev pages
  features/   Screens by area (assignments, work, quizzes, admin, privacy, site, …)
  lib/        Small helpers (CSV, downloads, time, monitoring)
  mocks/      MSW handlers and demo data (dev:mock and tests)
  worker/     Cloudflare Worker (SSR homepage)
  test/       Test setup and render helpers
e2e/          Playwright smoke, accessibility and responsive specs
```

## Conventions

- **Styling:** CSS Modules plus the variables in `src/ui/tokens.css`, taken from the ArcadIA
  Figma file. Never hardcode colors, sizes or radii in components. The brand green is darkened
  for text and buttons (`--color-primary`) so it meets WCAG AA; `--color-brand` is the Figma
  value, for decoration only.
- **Feedback:** use `useToast()` and `useConfirm()`. Never use `window.alert` or `confirm`.
- **Text:** every user-facing string goes through `t('key')` from `useI18n()`. Add the
  Spanish string in `src/i18n/es.ts` or `src/i18n/messages/*.ts`, and the English one in
  `src/i18n/en.ts` (feature screens fall back to Spanish when a key has no English yet).
  Public copy only promises what the backend guarantees.
- **Server data:** TanStack Query with keys like `['teacher', 'classes']`. Every screen
  handles loading (skeleton), empty (EmptyState) and error (ErrorState with retry), and
  every mutation shows success or failure.
- **New endpoints:** add the wrapper and types to `src/api/proposed.ts`, a handler in
  `src/mocks/handlers/`, and an entry in `API_PROPOSALS.md`, so the screen can be built
  before the backend lands. Record agreed shapes in `docs/MIGRATION_CONTRACT.md` §7.
- **CSV exports:** build them with `toCsv()` from `src/lib/csv.ts`, which neutralizes cells
  starting with `= + - @`.
- **Test IDs:** keep the `data-testid`s the e2e suites use (`login-email`,
  `login-password`, `login-submit`).
