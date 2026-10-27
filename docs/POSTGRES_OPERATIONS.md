# PostgreSQL operations

The backend runs on SQLite by default. This is the runbook for the PostgreSQL schema, the explicit Postgres API mode, rehearsing a SQLite transfer and the production cutover. For the schema itself see [POSTGRES_SCHEMA.md](POSTGRES_SCHEMA.md).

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
