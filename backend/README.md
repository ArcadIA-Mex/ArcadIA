# ArcadIA backend

The ArcadIA API: [Bun](https://bun.sh) + [Hono](https://hono.dev) in TypeScript. It serves the web app in `../web`, stores data in SQLite (default) or PostgreSQL, and answers AI requests through [OpenRouter](https://openrouter.ai), grounded in the bundled SEP textbook text.

## Run it

```bash
bun install
bun run seed:test   # optional: a test school with demo accounts (see the root README)
bun run dev         # http://localhost:3001, restarts on changes
```

No `.env` is needed to try it locally: `bun run dev` uses a development signing key, and AI calls return a placeholder until you add an OpenRouter key. For anything else, copy the example and fill in what you need:

```bash
cp .env.example .env
```

| Variable | When you need it |
|---|---|
| `OPENROUTER_API_KEY` | Real AI answers. (`OPENAI_API_KEY` is read as a fallback.) |
| `JWT_SECRET` | Anything except `bun run dev`: at least 32 bytes. Startup refuses short or known development secrets. |
| `ALLOWED_ORIGINS` | Extra browser origins. `http://localhost:3002` (the web dev server) and arcadialearning.org are allowed by default. |
| `LOG_LEVEL` | Optional. `debug`, `info` (default), `warn`, `error` or `silent`. Logs are one JSON object per line; see [Logging](#logging). |
| `DATABASE_ENGINE=postgres` + `DATABASE_URL` | Run on PostgreSQL instead of SQLite. |
| `ADMIN_PASSWORD` (+ `SCHOOL_NAME`, `ADMIN_EMAIL`, …) | Only for `bun run seed`, which creates a real school and its admin. |

`.env.example` documents the rest (Google sign-in, data folders, index and PDF paths).

On first start with an empty SQLite database, the server imports the curriculum indexes (`indices/`) and the bundled textbook text (`data/`) for grades 6–8 and 10–12. `GET /ready` returns 200 once every grade has both.

## Scripts

| Command | What it does |
|---|---|
| `bun run dev` / `start` | Start the API (dev mode watches files) |
| `bun run typecheck` | TypeScript check |
| `bun test` / `test:watch` | Unit, integration and lifecycle tests (in-memory SQLite, stubbed AI) |
| `bun run test:postgres` | PostgreSQL tests; needs `ARCADIA_TEST_DATABASE_URL` (a disposable local `*_test` database) |
| `bun run seed:test` | Reset the local database to a test school with demo accounts |
| `bun run seed` | Create a real school and admin (needs `ADMIN_PASSWORD`) |
| `bun run import-indices` | Re-import the curriculum indexes from `indices/` |
| `bun run ingest` | OCR source PDFs into textbook text (needs the PDFs plus `pdfinfo`, `pdftoppm` and `tesseract`) |
| `bun run db:check` / `db:status` / `db:migrate` | PostgreSQL connection check, migration status, apply migrations |
| `bun run db:preflight-sqlite` / `db:import-sqlite` / `db:verify-sqlite` | Copy a SQLite database into PostgreSQL (see [docs/POSTGRES_OPERATIONS.md](../docs/POSTGRES_OPERATIONS.md)) |
| `bun run setup:staging` | One-time staging initialization (see [docs/STAGING_SETUP.md](docs/STAGING_SETUP.md)) |

## Layout

```
src/
  index.ts          App setup: CORS, routes, health and readiness, boot-time content import
  routes/           One router per role, mounted under /api
    auth.ts           Login, registration with invite codes, Google sign-in, logout
    student.ts        Student work, quizzes, books, the AI agents
    teacher/          Split by area: agent, classes, insights, notes, curriculum, quizzes, assignments
    admin.ts          Users, invite codes, classes, timetables, AI limits, analytics
    chats.ts          Saved AI conversations
  services/         The logic behind the routes
    agents/           Explica, ResumIA, Destaca, Planifica, Busca, plus shared helpers
    rag.ts            Search over textbook passages for a grade and subject
    openai.ts         The OpenRouter client: timeout, retries, an 8-call concurrency limit
    assignmentGrading.ts, quizPipeline.ts, pedagogy.ts, ...
  db/               SQLite client and schema, PostgreSQL runtime and migrations runner
  middleware/       Auth (JWT plus session check) and rate limiting
  utils/            Small helpers: CSV cells, IDs, passwords, tokens, env
  scripts/          Command-line tools (seed, ingest, Postgres, SQLite transfer)
migrations/        PostgreSQL migrations (NNN_name.up.sql / .down.sql)
data/              Bundled textbook text (grades 6–8 and 10–12), loaded at boot
indices/           Curriculum indexes (units, sections, pages) per grade and book
tests/             unit/, integration/, lifecycle/ and postgres/, with shared helpers
```

## How AI answers are grounded

Every agent and generator follows the same path:

1. Search `pdf_chunks` for passages from the student's grade and subject (`services/rag.ts`).
2. Put only those passages into the prompt, with rules to answer from them and say so when they don't cover the question.
3. Return the answer with the book and page of the passages used.

The model never sees the open internet. When the text doesn't cover a question, the agent says so instead of guessing.

The exception is a standalone school question in the student chat ("¿Qué es un polígono regular?") that isn't about a textbook. The model answers it from its own general knowledge, still without internet access. Its only source is a label, "Conocimiento general de la IA (no viene de tus libros)" / "AI general knowledge (not from your textbooks)", with `externa: true`. The web app shows it with a note that the answer isn't 100% verifiable and AI can make mistakes. The answer never names invented books, pages or links.

Students control this with the "Permitir fuentes externas" / "Allow external sources" switch, which the web app sends as `allowExternal` on `POST /api/student/agent`. With `allowExternal: false`, a general question in one of the student's class subjects is answered only from that subject's textbooks. If it doesn't match a class, the response is a refusal with `externalBlocked: true` that doesn't use up a question. Requests without the field are treated as `true`, which is how the API behaved before.

## Database

- **SQLite** is the default. The schema is created at startup in `src/db/client.ts`.
- **PostgreSQL** is used when `DATABASE_ENGINE=postgres` is set explicitly; setting `DATABASE_URL` alone doesn't switch. Its schema lives in `migrations/`. The server never migrates on startup: run `bun run db:migrate` after a deploy that adds a migration.
- A column change has to be made in both places: the SQLite schema in `client.ts`, and a new migration.

Operations runbook: [docs/POSTGRES_OPERATIONS.md](../docs/POSTGRES_OPERATIONS.md). Schema reference: [docs/POSTGRES_SCHEMA.md](../docs/POSTGRES_SCHEMA.md).

## Logging

Runtime logs are one JSON object per line (`src/utils/logger.ts`), so Render's log search can filter on any field:

```json
{"ts":"2026-11-11T18:40:02.114Z","level":"info","event":"http.request","requestId":"1a2b3c4d-…","method":"GET","path":"/api/teacher/classes","status":200,"ms":42,"userId":"…","role":"docente","schoolId":"…"}
```

- **Every request** writes one `http.request` line: info below 400, warn for 4xx, error for 5xx. CORS preflights and healthy `/health` / `/ready` probes are debug only.
- **Request ids.** The web client sends `X-Request-Id` and the API echoes it back. The 8-character "código" a user sees on a server error is the start of that id: search the logs for it to find the request and any `http.unhandled` line with the cause.
- **Lines inside a request inherit its id**, so a service-level warning sits next to the access line it belongs to.
- **Events beyond `http.request`:**

  | Event | Level | Meaning |
  |---|---|---|
  | `http.unhandled` | error | An error reached the global handler; carries the stack. |
  | `ai.retry` / `ai.failed` | warn / error | The AI provider was retried / gave up (model, attempts, status, provider code). |
  | `ai.call` | debug | A successful AI call (model, attempts, ms, tokens). |
  | `search.expand_fallback` | warn | Query expansion or translation failed; the raw text was used instead. |
  | `rag.search_failed` | warn | A SQLite search strategy errored and returned no passages. |
  | `pedagogy.labels_empty`, `pedagogy.misconceptions_unparsed`, `pedagogy.prescription_failed` | warn | Part of the teacher's pedagogy report came back empty. |
  | `data.parse_failed` | warn | A stored JSON column could not be read (table and row id). |
  | `grading.file.graded` | info | The background worker graded an uploaded file (submission id, attempt, ms). |
  | `grading.file.failed` | warn, error on the 3rd and last attempt | Automatic file grading failed at `load`, `extract` or `grade`. Grading jobs run outside requests, so their lines use `requestId` = `grading-<submissionId>-a<attempt>`. |
  | `grading.worker_failed` | error | The grading worker's whole tick failed (usually the database). |
  | `document.parse_failed` | warn | A PDF, DOCX, text or image parser threw (file type and size, never the filename). |
  | `auth.oauth_failed` | info (`oauth_denied`), warn, error (configuration and provider failures) | Google sign-in failed; `code` matches the `oauth_error` the browser received. |
  | `auth.login_failed`, `auth.register_failed`, `auth.password_change_failed` | info | Why a password login, registration or password change was refused (`reason`, user id when known). The access line already marks it as a 4xx warning. |
  | `ratelimit.blocked` | warn | A client hit a rate limit (scope, IP, limit), logged once per client per window. |
  | `admin.rebuild_fts_failed`, `admin.reimport_indices_failed`, `pedagogy.refresh_failed` | error | The cause behind those routes' 500 responses. |
  | `student.external_sources_blocked` | info | A student question needed AI general knowledge but their "Allow external sources" switch was off, so it was refused without using a question (agent, grade). |
  | `student.answer_external_source` | info | A student question was answered from the AI's general knowledge instead of a textbook (agent, grade). |
  | `student.agent_failed`, `teacher.agent_failed` | error | An AI agent request failed (agent, prompt length, error). User and school are on the access line. |
  | `grading.submit_failed`, `grading.batch_item_failed` | warn | Grading a text submission on submit, or in the teacher's "grade with AI" batch, failed. `reason: GradeParseError` means the model's reply was unreadable; AI outages show as `ai.failed`. |
  | `assignments.generate_unparsed` | warn | A generated assignment wasn't valid JSON (reply length, `looksLikeJson`, `looksTruncated`). |
  | `quizzes.publish_failed` | error | Saving a published quiz failed. |
  | `pedagogy.refresh_scope` | debug | How many prompts a pedagogy refresh found, and how many survived subject scoping. |
  | `cors.rejected` | warn | A browser origin was refused, once per origin. Add it to `ALLOWED_ORIGINS` if it's yours. |
  | `server.started`, `db.ready`, `ai.not_configured` | info, info, warn | Startup: port, branch, commit, and whether an AI key is set. |
  | `db.quarantined`, `db.quarantine_failed`, `db.started_empty`, `db.repaired_invisible_grades` | error, error, error, warn | SQLite recovery at startup. |
  | `curriculum.import_started`, `curriculum.imported`, `content.chunks_imported`, `content.chunks_bound`, `content.chunks_missing`, `content.fts_rebuild_failed` | info or warn | Curriculum and textbook content loading. |
- **Content stays out.** Log ids, statuses, durations and sizes only. Never prompts, answers, file contents, emails, names, tokens or query strings.
- Command-line scripts (`src/scripts/`) keep their plain console output.

## Deploys

The staging API runs on Render from the `staging` branch (`bun run start`). Secrets live in Render's environment, never in the repo.
