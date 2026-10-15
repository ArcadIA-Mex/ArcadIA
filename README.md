# ArcadIA

The current browser application is `web/`. Its first live MVP batch is implemented
locally; see [MVP_BATCH_1.md](MVP_BATCH_1.md) for connected workflows, validation and
remaining release gates. The older Expo client remains for native work and demos.

ArcadIA is a Spanish-language AI learning platform for Mexican secundaria (grades 6-8)
and preparatoria (grades 10-12) students, built around the SEP curriculum. Students get
AI-assisted help through five agents — **explica** (explain), **resumia** (summarize),
**destaca** (highlight key concepts), **planifica** (plan/study), and **busca** (search)
— all grounded in the actual textbook content for their grade and subject. Teachers can
create classes, publish assignments and quizzes, and review/grade student work.

## Repo structure

```
backend/    Hono + Bun API server (TypeScript), SQLite database
web/        React DOM + TypeScript browser app, Rsbuild + Cloudflare Worker
expo/       React Native / Expo app (student + teacher UI)
e2e/        Real-provider diagnostic Playwright suite
```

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

## PostgreSQL migration foundation

The API defaults to SQLite. Setting `DATABASE_URL` alone does not switch persistence.
The API can use PostgreSQL when `DATABASE_ENGINE=postgres` is explicitly set.
The migration commands use Bun's native PostgreSQL driver and require PostgreSQL
15+ and Bun 1.3+. They do not import the SQLite client or start the API.

From `backend/`, with `DATABASE_URL` set in the environment or ignored `.env`:

```bash
bun run db:check     # read-only connectivity/version check
bun run db:status    # read-only migration history/checksum check
bun run db:migrate   # explicitly apply pending SQL migrations
bun run db:status    # confirm both migrations are applied
```

Use Render's internal URL from a Render service in the same account and region;
use its external URL from your laptop. Keep credentials out of Git and logs.
On Render, these commands run from the backend working directory in the service
Shell **after the commit containing them has been deployed**. Do not add them to
the start command: migration execution is a separate deployment step.

Migration 001 creates the 20 compatibility tables from `docs/POSTGRES_SCHEMA.md`;
002 creates the existing indexes and the PostgreSQL full-text expression index.
They preserve legacy data representations and do not import, seed, or repair data.
Memberships, R2, catalog versions, jobs, and ported HTTP routes are later tasks.
The separate `arcadia_schema_migrations` ledger records ordered file checksums;
never edit an applied migration. Add a new numbered migration instead.
Pending migrations and ledger writes commit atomically under a database lock.
Existing unmanaged tables or changed migration history cause failure rather than
being silently adopted. A status result reports history, not a full schema audit.
The first application requires an empty `public` schema. All migration objects
explicitly target that schema. For history errors the CLI prints a safe explanation;
database-driver error details are withheld because they can contain credentials.
Unknown command arguments are rejected; there is no `--dry-run` mode. Use
`db:status` to inspect pending migrations without applying them.

Matching `.down.sql` files support reviewed recovery on disposable databases;
there is deliberately no automatic production downgrade command. Dropping baseline
tables loses their data. Preserve/restore a snapshot and reconcile any subsequent
writes when planning production recovery.

New data-access code uses `src/db/postgres.ts` with parameterized `$1` queries and
transaction-scoped clients. Safe PostgreSQL bigint values become JSON numbers;
values outside JavaScript's safe integer range and non-finite numbers fail explicitly. Serialized text
payloads stay strings. SQLite SQL must be ported deliberately in each repository.

To verify against a **disposable local** PostgreSQL database named `arcadia_test`:

```bash
ARCADIA_TEST_DATABASE_URL=postgresql://postgres:password@localhost:5432/arcadia_test bun run test:postgres
```

The tests never use `DATABASE_URL`. Integration cases skip without the separate
test URL; unit checks still run. Test URLs cannot contain query parameters that
could override the local connection target. They cover every column, primary and
unique key, legacy CHECK constraint, foreign key, and named index, plus repeat
application, partial-history failure, CLI behavior, migration history drift, and
numeric handling. The runner and schema have been verified on Bun 1.3.0 and 1.4.2
against disposable local PostgreSQL; Render connectivity and actual retained data
have not been verified.

## PostgreSQL API (explicit opt-in)

The API routes and their search/data helpers support PostgreSQL. Keep
`DATABASE_ENGINE` unset (or `sqlite`) until the retained-data import and cutover
checks are complete. Do not enable PostgreSQL on the live service simply because
its tables exist: an empty database has no users or curriculum.

For a separate development environment, set `DATABASE_ENGINE=postgres` and
`DATABASE_URL` to the prepared development database, run `bun run db:status`, then
`bun run dev`. PostgreSQL startup checks migration history and fails if migrations
are pending; it does not apply migrations, import bundled content, repair records,
or open the SQLite database. The engine is selected once at process start.

Queries bind values separately from SQL. The shared query interface numbers positional
parameters for PostgreSQL; time expressions and full-text search use explicit
engine-specific SQL. Related publication/deletion and invitation-registration writes
run in transactions. PostgreSQL driver details are suppressed in application errors.

`bun run test` uses in-memory SQLite even if a local `.env` selects PostgreSQL.
`bun run test:postgres` also runs schema and isolated API workflow checks when
`ARCADIA_TEST_DATABASE_URL` names an empty disposable local `_test` database. The
API checks cover auth, role/group access, reads, search, publication, submission,
grading, deletion, and rollback. CI runs them against a PostgreSQL service.

Legacy SQLite-only seed, PDF ingestion, and content-transfer scripts remain for
SQLite maintenance; they are not PostgreSQL data import tools. The admin index
reimport and chunk-binding helpers use the selected engine. Retained-data transfer
and production cutover are separate steps.

Migration `003_fractional_scores` preserves fractions in existing assignment scores
and assignment/bulk maximums. Apply it explicitly before running the PostgreSQL
API or importer. It does not change existing manual-grading rounding rules. Its
down migration refuses to round fractional values back to integers.

Curriculum reimport validates every requested folder and JSON file before any
replacement begins. Missing or empty folders, malformed nodes, invalid page
numbers, and curriculum files without usable units reject the entire request. Existing
credit/teacher-guide exclusions remain, but each requested grade must still
contain usable replacement curriculum.
Database insertion failures roll back the whole replacement; unrequested grades
are preserved. Fix incomplete input rather than using an empty import to clear data.

## SQLite transfer rehearsal

Use a closed, verified SQLite backup, never the live database file. The importer
reads the file into a read-only in-memory snapshot and requires its SHA-256.
`ARCADIA_IMPORT_DATABASE_URL` is separate from `DATABASE_URL`. Without explicit
production flags, it only accepts local databases whose names end in `_test` or
`_rehearsal`. Apply migrations to that disposable destination explicitly before importing.

```bash
export ARCADIA_IMPORT_DATABASE_URL='postgresql://user:password@127.0.0.1:5432/arcadia_rehearsal'
DATABASE_URL="$ARCADIA_IMPORT_DATABASE_URL" bun run db:migrate
bun run db:import-sqlite /absolute/path/prepared.db VERIFIED_SHA256
bun run db:verify-sqlite /absolute/path/prepared.db VERIFIED_SHA256
```

Import requires all 20 destination application tables to be empty and copies
explicit column values in one transaction. It never truncates, upserts, repairs,
or changes source data. Existing IDs, timestamps, JSON text, attachment text,
and individual prompt limits are preserved. User `created_by` links are restored
after all users exist, within the same transaction. Search indexes are maintained
by PostgreSQL during insertion; SQLite FTS internals are not copied.

Every table's count and every column value are checked before commit, using
SHA-256 over a canonical representation sorted by primary key. The separate
verification command repeats those checks in a read-only PostgreSQL transaction.
Unknown tables/columns, broken source references, null IDs, incompatible types,
and nonempty destinations stop the operation. Failures during import roll back
all application inserts; the migration ledger remains intact. Reports contain
only counts and hashes, not record values or credentials.

The retained-data rehearsal preserves the six existing prompt-limit rows while
keeping PostgreSQL defaults at 30/10 as approved. A separately approved missing-user
placeholder belongs in the prepared source copy, not in schema migrations or
an automatic repair inside this importer. Re-audit a fresh snapshot before the
production cutover; the retained-data smoke worker remains local-only. Production
transfer requires the explicit options below.

To exercise the transferred snapshot through the backend without retaining test
writes, run the explicit local-only smoke check, then verify the source again:

```bash
bun run tests/postgres/retained-worker.ts
bun run db:verify-sqlite /absolute/path/prepared.db VERIFIED_SHA256
```

The smoke check uses the same `ARCADIA_IMPORT_DATABASE_URL`, requires a
`_rehearsal` database, exercises retained active accounts with temporary local
JWTs, mocks AI, and rolls back all workflow writes in one transaction. It does
not verify real passwords, external AI providers, frontend behavior, or Render
networking. The follow-up comparison confirms that the retained rows are unchanged.
Run manual down migrations inside a transaction; the score rollback checks and
column conversions must share the same table locks.

## Production cutover from a Mac

Use the migration branch's `backend` directory and the same reviewed commit for
the importer and deployed backend. No frontend changes are required. Prepare the
release and record the current backend commit, environment settings, SQLite disk
path, and deployment/start commands before scheduling downtime. Keep the existing
SQLite disk and both original/prepared backups. Do not run seed or setup scripts
as part of this cutover.

Use Render's **external** PostgreSQL URL on the Mac; the backend uses its
**internal** URL in the same Render region after cutover. See
[Render connections](https://render.com/docs/postgresql-creating-connecting).
Restrict external access to the operator's IP where practical. Independently copy
the destination's external hostname, database name, and username from the database
dashboard; these assertions must match the URL. Never paste credentials into chat,
commit them, or put a literal production URL in shell history.

In a Mac **zsh** terminal, enter the external URL at the hidden prompt with
`?sslmode=verify-full` as its only query option (replace an existing `sslmode`, do
not append duplicates). Certificate or hostname errors must be fixed, not bypassed.

```zsh
umask 077
read -s 'ARCADIA_IMPORT_DATABASE_URL?External PostgreSQL URL (hidden): '
printf '\n'
export ARCADIA_IMPORT_DATABASE_URL

# Replace these three nonsecret values from the database dashboard.
target_flags=(--production --expect-host 'EXTERNAL_HOSTNAME' \
  --expect-database 'DATABASE_NAME' --expect-role 'DATABASE_USERNAME')
```

1. Inspect the selected destination and apply any pending checked-in migrations
   explicitly. `db:status`/`db:migrate` use `DATABASE_URL`, so scope the verified
   external URL to each command below; they do not use `target_flags`. Review the
   dashboard identity before these commands. No application data should exist at
   the destination. Preflight will refuse populated application tables.

   ```zsh
   DATABASE_URL="$ARCADIA_IMPORT_DATABASE_URL" bun run db:status
   DATABASE_URL="$ARCADIA_IMPORT_DATABASE_URL" bun run db:migrate
   ```

2. Enable maintenance on the backend and pause every other writer (workers,
   scheduled jobs, admin scripts, and private-network callers); allow in-flight
   writes to finish. [Render maintenance mode](https://render.com/docs/maintenance-mode)
   only blocks public traffic: the running service remains accessible privately.
   Hold this pause through verification and the backend switch. Prevent unrelated
   deployments during this window.

3. Create a fresh standalone SQLite `.backup` on Render while writes are paused,
   check integrity and SHA-256, and download it to the private backup folder on the
   Mac. Compare hashes again. Re-audit this fresh source and prepare a separate
   copy if the approved missing-user repair is still necessary. Preserve the
   original and record every repair; do not automatically reuse an earlier
   snapshot or its checksum. Audit/schema failures stop cutover.

4. Set the final prepared snapshot path and its independently verified checksum.
   Preflight checks source integrity, table/column/type compatibility, migration
   history, destination identity, and empty destination tables without writing.
   It reports source counts/hashes; it neither reserves the database nor guarantees
   every insertion constraint. The import repeats its checks under locks.

   ```zsh
   snapshot='/absolute/path/final-prepared.db'
   checksum='FINAL_VERIFIED_SHA256'
   bun run db:preflight-sqlite "$snapshot" "$checksum" "${target_flags[@]}"
   bun run db:import-sqlite "$snapshot" "$checksum" "${target_flags[@]}" --writes-paused
   bun run db:verify-sqlite "$snapshot" "$checksum" "${target_flags[@]}"
   ```

   `--writes-paused` is the operator's acknowledgement, not a command that stops
   writers. Production requires matching host/database/role assertions and
   `sslmode=verify-full`; the connected database and authenticated login
   (`session_user`) are checked before transfer. The effective permissions role
   (`current_user`) may differ after managed credential rotation. Failures print no driver details or data values. Save successful
   count/hash reports privately. If the connection drops at commit, run verification
   before deciding whether to retry; never empty tables to force a rerun.

5. With traffic still paused, deploy the reviewed backend commit with
   `DATABASE_ENGINE=postgres` and `DATABASE_URL` set to Render's internal URL.
   Start the API without seed/setup tasks. Confirm startup's migration check,
   health, real login, role access, retained curriculum/search, and existing
   assignment reads. Use designated test records for any write smoke tests and
   record them; full source equality applies before those writes. Never run
   `retained-worker.ts` against production. Keep the frontend unchanged.

6. Only after checks pass, reopen public traffic and resume writers. Monitor
   sanitized logs and key workflows. Keep the SQLite disk/backups until the
   retention and recovery decision is made. Remove the local credential with
   `unset ARCADIA_IMPORT_DATABASE_URL` when finished.

### If cutover fails

Before production accepts new writes, keep maintenance enabled, restore the
recorded SQLite backend configuration/commit, confirm it uses the original
`/data/arcadia.db` (or recorded override), validate startup, then reopen traffic.
The importer never edits that source; leave PostgreSQL intact for diagnosis.
No down migration, truncation, disk deletion, or backup overwrite is needed.

Once real writes have reached PostgreSQL, the old SQLite copy is stale. Pause
writes and preserve fresh backups of both databases. Reconcile those new records
before switching back, or fix forward on PostgreSQL; an immediate engine toggle
would lose access to post-cutover data. This importer is not a reverse-sync tool.

## Browser frontend setup

```bash
cd web
npm ci
npm run dev             # real API; first MVP batch
npm run dev:demo        # full feature prototypes with mock data
npm run e2e:mvp         # disposable real backend; requires Bun
PUBLIC_API_URL=http://localhost:3001 npm run build
```

Use the actual backend URL for staging/production builds, with mocks disabled.
See [web/README.md](web/README.md) for details.

## Native frontend setup (Expo)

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
- **Browser app:** TypeScript, lint, unit tests and production client/Worker build.
- **Browser workflows:** mock accessibility/responsive smoke plus the disposable real-API MVP classroom loop.
- **CI required:** succeeds only when all four jobs succeed. Use this stable check name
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

Web lint and TypeScript checks are required; Expo lint/typechecking are not gates.
The legacy native client needs separate verification before native releases.
The root `e2e/` suite remains manual
because it is a diagnostic suite requiring running services, real accounts, and AI
calls. The web export does not validate native iOS/Android builds.

This pipeline does not deploy or publish anything. Cloudflare frontend and Render
backend deployment settings are managed separately.

## Production

The frontend is hosted on Cloudflare at https://arcadialearning.org, following the
project owner's hosting clarification. The Bun + Hono backend runs on Render.
The specific Cloudflare product (Pages or Workers), build settings, and deployment
branch are managed in Cloudflare and are not established by this repository.

Backend production environment variables (API keys, JWT secret, admin seed
credentials) and the current ingested book database live in Render — not in this
repo — and are managed separately from local development. The deployed persistence
engine must be verified at release; setting `DATABASE_URL` alone does not switch it.

### Current frontend implementation

The React DOM + TypeScript browser frontend in `web/` is built with Rsbuild and
packaged as a Cloudflare Worker. Authenticated routes are client-rendered and the
public homepage has an SSR implementation. These repository capabilities do not
confirm which commit or configuration is currently deployed. Expo is retained for
native functionality; its removal is a separate retirement decision.

The backend remains on Render. PostgreSQL, private R2 file storage, and Render
background processing are separate migration work; retaining Cloudflare frontend
hosting does not imply those changes have already been deployed.

## Notes for new contributors

- Don't commit `.env` files — they're gitignored for a reason (secrets + machine-specific
  paths).
- `backend/indices/` holds the curriculum table of contents (unit titles, page numbers)
  per grade/subject and *is* checked into git — it's structural data, not the textbook
  content itself.
- Grades 6-8 use the secundaria SEP curriculum; grades 10-12 (preparatoria) were added
  later and follow the same content model.
