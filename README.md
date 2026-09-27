# ArcadIA

ArcadIA is a Spanish-language AI learning platform for Mexican secundaria (grades 6-8)
and preparatoria (grades 10-12) students, built around the SEP curriculum. Students get
AI-assisted help through five agents — **explica** (explain), **resumia** (summarize),
**destaca** (highlight key concepts), **planifica** (plan/study), and **busca** (search)
— all grounded in the actual textbook content for their grade and subject. Teachers can
create classes, publish assignments and quizzes, and review/grade student work.

## Repo structure

```
backend/    Hono + Bun API server (TypeScript), SQLite database
expo/       React Native / Expo app (student + teacher UI)
e2e/        Playwright end-to-end tests
docs/       Target architecture, migration contract, and PostgreSQL schema
```

Planning documents: [architecture decisions](docs/ARCHITECTURE_DECISIONS.md),
[migration contract](docs/MIGRATION_CONTRACT.md), and
[PostgreSQL schema](docs/POSTGRES_SCHEMA.md). These describe the target migration;
the current runtime remains documented below.

## Prerequisites

- [Bun](https://bun.sh) 1.3+ (backend and e2e)
- Node 20+ and npm (expo app)
- An [OpenRouter](https://openrouter.ai/keys) API key (powers every AI feature)

## Getting the data

The code in this repo does **not** include two things you'll need to run it locally:

1. **`arcadia.db`** — the SQLite database with all ingested textbook content, curriculum
   structure, and seeded test accounts. Download it from this repo's
   [Releases page](../../releases/tag/seed-data-v1) (attached as `arcadia.db` on the
   `seed-data-v1` release) — it's too large for git and isn't something you regenerate
   casually. Put it anywhere on your machine and point `DATA_DIR` at that folder (see
   below).
2. **Source textbook PDFs** — only needed if you want to *re-ingest* books (add a new
   grade/subject, or refresh existing content). If you're just developing features
   against existing content, you don't need these at all.

## Backend setup

```bash
cd backend
bun install
cp .env.example .env
```

Edit `.env`:

| Variable | What to put |
|---|---|
| `OPENROUTER_API_KEY` | Your own key from openrouter.ai. Without it, AI features return placeholders and assignment generation fails. |
| `JWT_SECRET` | Any long random string, e.g. `openssl rand -hex 32`. Never reuse someone else's — this is what signs login sessions. |
| `DATA_DIR` | A local folder where you've placed `arcadia.db` (from "Getting the data" above), e.g. `/Users/you/arcadia-data`. |

Everything else in `.env.example` is optional — leave it commented out unless you have a
specific reason to override it (see the comments in that file).

Run it:

```bash
bun run dev        # starts the API on http://localhost:3001 with hot reload
bun test           # run the backend test suite
```

Other useful scripts (see `backend/package.json`):
- `bun run seed` / `bun run seed:test` — seed test accounts into your local DB
- `bun run import-indices` — reload the curriculum index JSON files under `backend/indices/`
- `bun run ingest` — re-ingest source PDFs into the DB (requires `PDF_GRADE*_PATH` /
  `PDF_HS_*_PATH` env vars pointing at your local textbook folders)

## Frontend setup (expo)

```bash
cd expo
npm install
npm run start-web-local   # or `npm run start` for the tunneled/device version
```

The app talks to `http://localhost:3001` by default ([expo/lib/api.ts:7](expo/lib/api.ts#L7)).
Set `EXPO_PUBLIC_API_URL` to point it at a different backend (e.g. the production API)
instead.

## E2E tests

```bash
cd e2e
bun install
cp .env.example .env   # fill in real teacher/student test account credentials
bun run test
```

## Pull request CI

GitHub Actions runs `.github/workflows/ci.yml` for every pull request, regardless
of its source or target branch. This includes development branches, `staging`, and
`main`, and reruns when commits are pushed or a PR is reopened or retargeted.
You can also run it manually from the Actions tab. Superseded runs are cancelled.

The pipeline uses Bun 1.3.3 and Node 22 and checks:

- **Backend tests:** unit, integration, and assignment lifecycle tests using an
  in-memory SQLite database and mocked AI. No API keys or seed database are needed.
- **Frontend tests and web build:** Bun unit tests and a production Expo web export.
- **CI required:** succeeds only when both jobs succeed. Use this stable check name
  in branch protection rules.

Dependencies are installed from `backend/bun.lock` and `expo/package-lock.json`.
To reproduce the checks locally:

```bash
(cd backend && bun install --frozen-lockfile && bun run test)
(cd expo && npm ci && npm run test && npm run build:web)
```

After committing and pushing the workflow to the branches used for PRs, let it run
once, then configure branch protection or rulesets for development branches,
`staging`, and `main`: require pull requests and require **CI required** to pass.
On `main`, also require **check-source-branch** from the separate staging-to-main
workflow. The workflow files alone do not configure GitHub's merge restrictions.

Initial scope: lint and TypeScript checks are not CI gates yet. The initial local
audit found 14 frontend lint errors (plus 90 warnings) and 39 TypeScript errors;
these need cleanup before enabling those gates. The `e2e/` suite remains manual
because it is a diagnostic suite requiring running services, real accounts, and AI
calls. The web export does not validate native iOS/Android builds.

This pipeline does not deploy or publish anything. Existing Render deployment
settings are managed separately.

## Production

The live site runs on Render, connected to this repo's `main` branch. Production
environment variables (API keys, JWT secret, admin seed credentials) and the ingested
book database live directly in Render — not in this repo — and are managed separately
from local development.

## Notes for new contributors

- Don't commit `.env` files — they're gitignored for a reason (secrets + machine-specific
  paths).
- `backend/indices/` holds the curriculum table of contents (unit titles, page numbers)
  per grade/subject and *is* checked into git — it's structural data, not the textbook
  content itself.
- Grades 6-8 use the secundaria SEP curriculum; grades 10-12 (preparatoria) were added
  later and follow the same content model.
