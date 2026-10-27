# ArcadIA

**An AI learning platform for Mexican middle and high schools, grounded in the official SEP textbooks.**

Students ask questions and get explanations, summaries and study plans drawn from their own textbook pages, with citations. Teachers create tasks and quizzes from a textbook unit, review AI-drafted grades before releasing them, and see which students need attention. School admins set up classes, invite students and manage AI limits.

Live staging site: **https://staging.arcadialearning.org**

![Teacher home: submissions to review, inactive students and upcoming work](docs/screenshots/teacher-dashboard.jpg)

## Branches: `staging` and `main`

| Branch | What it holds |
|---|---|
| **`staging`** (default) | The current product: the React web app in `web/` and the API in `backend/`. Every change lands here through a pull request, and it deploys to staging.arcadialearning.org. |
| **`main`** | The original Expo (React Native) app that preceded the web app, in `expo/`. It's kept for reference and only updated from `staging`. |

All the instructions below are for `staging`.

## What it does

| | |
|---|---|
| **Students** | *Para hoy* (today's classes and due work), *Continúa donde te quedaste* (pick up the last page read), *Mi progreso* (real grades per subject), a textbook reader, and five AI assistants (Explica, ResumIA, Destaca, Planifica, Busca) that answer from the student's textbook with page citations. |
| **Teachers** | *Necesita tu atención* (work to review, inactive students), a per-class *Estudiantes en foco* spotlight, a 3-step task wizard that generates questions from a textbook unit, quizzes, AI-drafted grading that the teacher approves before students see it, CSV export, and an AI teaching assistant. |
| **Admins** | A *Configura tu escuela* checklist (teachers, classes, timetables, invite codes, AI limits), user management, class timetables, AI limits and usage analytics. |

Planned features that aren't built yet are listed in [docs/ROADMAP.md](docs/ROADMAP.md).

| Student | Class spotlight | Admin |
|---|---|---|
| ![Student home](docs/screenshots/student-dashboard.jpg) | ![Teacher class page with the student spotlight](docs/screenshots/teacher-class.jpg) | ![Admin home with the setup checklist](docs/screenshots/admin-dashboard.jpg) |

## Quickstart

You need [Bun](https://bun.sh) 1.3+ (the backend) and [Node.js](https://nodejs.org) 22 with npm (the web app).

```bash
git clone https://github.com/ArcadIA-Mex/ArcadIA.git
cd ArcadIA
```

### Option 1: just the web app, with sample data (2 minutes)

The web app can run on a built-in mock API, with no backend needed.

```bash
cd web
npm ci
npm run dev:demo
```

Open http://localhost:3002/ingresar. The *Entrar como docente / estudiante / administración* buttons fill in a demo account; then press *Entrar a mi aula*. (Or type one: `docente@demo.mx`, `estudiante@demo.mx` or `admin@demo.mx`, password `arcadia123`.) AI answers are simulated.

### Option 2: the full stack

**1. Backend** (in one terminal):

```bash
cd backend
bun install
bun run seed:test   # creates a test school with demo accounts
bun run dev         # API on http://localhost:3001
```

The first start loads the bundled textbook content and curriculum for grades 6–8 and 10–12 (about 20,000 passages), which takes a few seconds. `http://localhost:3001/ready` reports when it's done.

AI features need an [OpenRouter](https://openrouter.ai/keys) key. Without one, AI answers come back as a placeholder; everything else works. To add one:

```bash
cp .env.example .env   # then set OPENROUTER_API_KEY=...
```

**2. Web app** (in a second terminal):

```bash
cd web
npm ci
npm run dev   # http://localhost:3002, talks to the backend on :3001
```

Sign in with a test account (password `Test1234!`):

| Role | Email |
|---|---|
| Teacher | `teacher1@test.com` (2° de secundaria, group A) |
| Student | `student1@test.com` |
| Admin | `admin@test.com` |

## Project structure

```
backend/     Bun + Hono API (TypeScript). SQLite by default, PostgreSQL for production.
  src/routes/      HTTP routes by role; routes/teacher/ is split by area
  src/services/    AI agents, retrieval over textbook text, grading, quiz pipeline
  migrations/      PostgreSQL migrations
  data/, indices/  Bundled textbook text and curriculum indexes
web/         React 19 + TypeScript app, built with Rsbuild, served by a Cloudflare Worker
  src/features/    One folder per area (assignments, classes, chat, work, admin, ...)
  src/ui/          Shared components and design tokens
  src/mocks/       MSW mock API for demos and tests
  e2e/, e2e-mvp/   Playwright tests: mock smoke + accessibility, and a real-backend classroom flow
e2e/         Manual diagnostic suite against real AI providers
docs/        Roadmap, PostgreSQL operations, chat history design
```

More detail: [backend/README.md](backend/README.md) and [web/README.md](web/README.md).

## How it works

```
Browser ── React app (web/) ──HTTPS──▶ Hono API (backend/) ──▶ SQLite or PostgreSQL
              │                              │
   Cloudflare Worker serves the app    retrieves textbook passages for the
   and renders the public homepage     student's grade and subject, then asks
                                        an LLM through OpenRouter to answer
                                        only from those passages
```

Answers are grounded: every AI feature first searches the bundled SEP textbook text for the student's grade and subject, then sends only those passages to the model and returns the book and page with the answer.

## Tests

```bash
# web/
npm run typecheck && npm run lint && npm test   # TypeScript, ESLint, Vitest
npm run e2e                                     # Playwright on the mock API, desktop and mobile, with axe accessibility checks
npm run e2e:mvp                                 # real backend classroom flow: admin setup, teacher task, student submission, grading

# backend/
bun run typecheck && bun test                   # unit, integration and lifecycle tests (in-memory SQLite, stubbed AI)
bun run test:postgres                           # needs ARCADIA_TEST_DATABASE_URL pointing at a disposable Postgres 15+
```

## CI and deployment

- **CI** ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs on every pull request and every push to `staging`:
  - backend typecheck, tests and PostgreSQL tests
  - web typecheck, lint, unit tests and production build
  - both Playwright suites

  `CI required` passes only when all of them do.
- **PR conventions** ([.github/workflows/pr-conventions.yml](.github/workflows/pr-conventions.yml)) checks that PR titles and commits follow Conventional Commits.
- **Deploys:**
  - The web app deploys to Cloudflare Workers (the `arcadia-demo` Worker) on every push to `staging`: staging.arcadialearning.org and demo.arcadialearning.org.
  - The API deploys to Render from `staging`.
  - After a merge that adds a migration, run `bun run db:migrate` against the staging database. See [docs/POSTGRES_OPERATIONS.md](docs/POSTGRES_OPERATIONS.md).

## Contributing

Branch naming, commit style and the review rule (the other maintainer approves and merges) are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Docs

| | |
|---|---|
| [CONTRIBUTING.md](CONTRIBUTING.md) | Branches, commits, pull requests |
| [docs/ROADMAP.md](docs/ROADMAP.md) | What we'd build next, teacher side first |
| [backend/README.md](backend/README.md) | API layout, environment, scripts, database |
| [web/README.md](web/README.md) | Web app scripts, routes, tests, deploys |
| [web/DEMO.md](web/DEMO.md) | Running a demo on mock data |
| [docs/API_PROPOSALS.md](docs/API_PROPOSALS.md) | Endpoint contracts for roadmap features |
| [docs/POSTGRES_OPERATIONS.md](docs/POSTGRES_OPERATIONS.md) | Migrations, SQLite transfer, production cutover |
| [docs/POSTGRES_SCHEMA.md](docs/POSTGRES_SCHEMA.md) | PostgreSQL schema |
| [docs/CHAT_HISTORY.md](docs/CHAT_HISTORY.md) | How AI chat history is stored |
| [e2e/README.md](e2e/README.md) | The manual real-provider test suite |
