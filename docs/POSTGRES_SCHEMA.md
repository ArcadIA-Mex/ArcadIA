# ArcadIA PostgreSQL Schema Contract

Date: September 21, 2026

Status: Compatibility-first schema specification. Baseline tables and indexes are implemented in `backend/migrations/001_compatibility_schema.up.sql` and `002_compatibility_indexes.up.sql` and tested on disposable local PostgreSQL. No Render migration has been applied; section 7 additions remain planned.

Companion architecture and migration documents were supplied separately. This schema contract is included here as the reference for the PostgreSQL foundation.

## Retained-data compatibility correction (October 2026)

Migration `003_fractional_scores` changes only `published_assignments.max_score`,
`assignment_submissions.score`, `assignment_submissions.ai_score`, and
`bulk_grading_sessions.max_score` to `double precision`. SQLite's INTEGER affinity
already permits fractions in these existing fields, and existing API workflows
produce them. The correction preserves that behavior; it adds no future features.
The initial definitions below describe migrations 001/002; migration 003 supersedes
those four types. Whole-number values remain numerically identical. Unsafe integer
conversions are rejected, and the down migration refuses to discard fractions.

PostgreSQL prompt-limit defaults remain 30/10 by explicit user choice. Every existing
limit value is copied from the retained snapshot, even when it differs from a default.

## 1. Binding migration rule

**The initial PostgreSQL schema must match the existing SQLite application schema.** Preserve all 20 application tables, every existing column, IDs, values, declared nullability, defaults, CHECK constraints, foreign keys, delete actions, and unique keys, subject only to the engine differences explicitly listed below. Include all 30 additive column migrations in [backend/src/db/client.ts](../backend/src/db/client.ts), not just its original CREATE TABLE statements.

Existing table definitions supersede the earlier redesign; new tables remain defined separately in section 7. Do not move fields out of `users`, replace legacy textbook fields, replace text JSON with JSONB, replace integer flags with booleans, convert timestamps to date/time types, add tenant columns to existing tables, drop duplicated fields, or impose stricter validation on existing tables. Existing API behavior remains the compatibility target.

The definitions below were assembled from the current source CREATE TABLE and ADD COLUMN statements in an isolated in-memory SQLite database. No production database was opened. An older deployed database may have a different migration history; compare its table/column/foreign-key metadata during the small import and record any differences before applying target constraints.

## 2. Necessary engine translations

| SQLite representation | Initial PostgreSQL representation | Compatibility rule |
| --- | --- | --- |
| `TEXT` | `text` | Preserve strings exactly, including serialized JSON, schedule/date strings, IDs, and attachment data |
| `INTEGER` | `bigint` | Preserve SQLite's signed 64-bit integer capacity, including numeric flags and Unix-second timestamps |
| `REAL` | `double precision` | Preserve floating-point scores and percentages; do not introduce decimal rounding |
| `DEFAULT (unixepoch())` | `DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)` | Continue generating whole Unix seconds; no timestamp-unit change |
| `PRIMARY KEY`, `UNIQUE`, `CHECK`, `REFERENCES` | Same declarations | No additional constraints; preserve existing CASCADE actions and default NO ACTION behavior |
| FTS5 virtual table `pdf_chunks_fts` | PostgreSQL full-text expression index and adapted retrieval SQL | Engine-specific derived search structure; source text remains unchanged |

`NOT NULL` appears only where the source declares it, except PostgreSQL primary keys intrinsically require non-NULL keys. SQLite's ordinary text primary keys can admit NULL on non-STRICT tables: check retained IDs/`schema_meta.key` and stop on NULL rather than silently replacing them. Current application-generated IDs remain unchanged.

SQLite uses type affinity; PostgreSQL enforces types. The importer must report non-integer values in integer columns, invalid real values, embedded NUL characters in text, and any other unrepresentable retained values. Do not silently coerce, discard, deduplicate, or repair records to make an import pass. For ordinary valid application records the mapping is direct.

PostgreSQL drivers may return `bigint` as strings or JavaScript BigInt. The data-access layer must preserve the existing API's numeric output where values fit JavaScript's safe integer range, explicitly handle values outside it, and never leak BigInt into JSON serialization. Nullable defaults stay nullable: do not replace explicit NULL values with defaults during import.

Keep ordinary UNIQUE semantics, including multiple NULL-scoped `prompt_limits` rows. Do not use `NULLS NOT DISTINCT`, case-insensitive email indexes, new range checks, composite tenant FKs, or new session-token uniqueness in this baseline. Match the existing case-sensitive email uniqueness using a deterministic PostgreSQL collation; any future email normalization is separate work.

## 3. Exact application table definitions

These SQL blocks describe the target schema after all existing additive SQLite migrations. Column order is retained, including appended columns. They are a specification to move into ordered migration files, not a migration runner. Referenced tables appear before their dependents; `users.created_by` is a self-reference.

### `schools`

School identity and registration code.

```sql
CREATE TABLE schools (
  id text PRIMARY KEY,
  name text NOT NULL,
  code text UNIQUE NOT NULL,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);
```

### `users`

Existing login/profile plus school, role, grade, and group. These fields remain on users.

```sql
CREATE TABLE users (
  id text PRIMARY KEY,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  nombre text NOT NULL,
  apellido text NOT NULL,
  role text CHECK(role IN ('estudiante','docente','admin')) NOT NULL,
  grade bigint CHECK(grade IN (6,7,8,10,11,12) OR grade IS NULL),
  group_name text,
  school_id text NOT NULL REFERENCES schools(id),
  school_type text NOT NULL DEFAULT 'secundaria',
  is_active bigint DEFAULT 1,
  created_by text REFERENCES users(id),
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  last_login bigint
);
```

### `invite_codes`

Existing single-use invitation records; retain their current role/grade and redemption fields.

```sql
CREATE TABLE invite_codes (
  code text PRIMARY KEY,
  role text NOT NULL,
  grade bigint,
  group_name text,
  school_id text NOT NULL REFERENCES schools(id),
  created_by text NOT NULL REFERENCES users(id),
  used_by text REFERENCES users(id),
  used_at bigint,
  expires_at bigint NOT NULL,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);
```

### `sessions`

Refresh-token records. Token hashes are not made unique and session deletion behavior is unchanged.

```sql
CREATE TABLE sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
  refresh_token_hash text NOT NULL,
  expires_at bigint NOT NULL,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);
```

### `pdf_chunks`

Existing extracted textbook content, including duplicated catalog metadata and approximate page references.

```sql
CREATE TABLE pdf_chunks (
  id text PRIMARY KEY,
  grade bigint NOT NULL,
  subject text NOT NULL,
  book_title text NOT NULL,
  file_name text NOT NULL,
  chunk_index bigint NOT NULL,
  content text NOT NULL,
  page_approx bigint,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  school_type text NOT NULL DEFAULT 'secundaria',
  discipline text,
  unit_id text
);
```

### `prompt_logs`

Existing learning-agent history and token totals.

```sql
CREATE TABLE prompt_logs (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
  school_id text NOT NULL REFERENCES schools(id),
  grade bigint,
  group_name text,
  agent text NOT NULL CHECK(agent IN ('explica','resumia','destaca','planifica','busca')),
  subject text,
  prompt text NOT NULL,
  response_preview text,
  tokens_used bigint DEFAULT 0,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);
```

### `prompt_limits`

Existing scoped usage limits. Ordinary UNIQUE retains the existing NULL-distinct behavior.

```sql
CREATE TABLE prompt_limits (
  id text PRIMARY KEY,
  school_id text NOT NULL,
  grade bigint,
  group_name text,
  student_id text REFERENCES users(id),
  agent text,
  daily_limit bigint NOT NULL DEFAULT 30,
  busca_daily_limit bigint NOT NULL DEFAULT 10,
  is_enabled bigint DEFAULT 1,
  updated_by text REFERENCES users(id),
  updated_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  UNIQUE(school_id, grade, group_name, student_id, agent)
);
```

### `key_concepts`

Teacher guidance. concepts remains serialized text; no new uniqueness constraint.

```sql
CREATE TABLE key_concepts (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES users(id),
  school_id text NOT NULL REFERENCES schools(id),
  grade bigint NOT NULL,
  group_name text,
  subject text NOT NULL,
  concepts text NOT NULL,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  updated_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);
```

### `classes`

Existing teacher/class/cohort records and optional schedule strings.

```sql
CREATE TABLE classes (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES users(id),
  school_id text NOT NULL REFERENCES schools(id),
  grade bigint NOT NULL,
  group_name text NOT NULL,
  subject text NOT NULL,
  is_active bigint DEFAULT 1,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  day_of_week bigint,
  start_time text,
  end_time text
);
```

### `class_notes`

Teacher notes. Keep date strings, nullable content, and the existing compound uniqueness.

```sql
CREATE TABLE class_notes (
  id text PRIMARY KEY,
  class_id text NOT NULL,
  teacher_id text NOT NULL,
  note_date text NOT NULL,
  content text DEFAULT '',
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  updated_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  UNIQUE(class_id, teacher_id, note_date)
);
```

### `class_note_files`

Existing attachment metadata and base64 payload. Keep file_data for the compatibility import; R2 changes come separately.

```sql
CREATE TABLE class_note_files (
  id text PRIMARY KEY,
  note_id text NOT NULL REFERENCES class_notes(id) ON DELETE CASCADE,
  class_id text NOT NULL,
  teacher_id text NOT NULL,
  filename text NOT NULL,
  mime_type text,
  file_size bigint,
  file_data text NOT NULL,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);
```

### `toc_items`

Existing textbook TOC and curriculum hierarchy. Preserve parent_id and unit relationships without inventing foreign keys.

```sql
CREATE TABLE toc_items (
  id text PRIMARY KEY,
  grade bigint NOT NULL,
  book_title text NOT NULL,
  file_name text NOT NULL,
  subject text NOT NULL,
  unit_name text NOT NULL,
  page_number bigint,
  item_order bigint NOT NULL DEFAULT 0,
  school_type text NOT NULL DEFAULT 'secundaria',
  discipline text,
  parent_id text,
  depth bigint NOT NULL DEFAULT 0,
  page_end bigint,
  is_exact_science bigint
);
```

### `pedagogy_cache`

Existing analysis cache. Preserve the encoded grade_group key and its current uniqueness.

```sql
CREATE TABLE pedagogy_cache (
  id text PRIMARY KEY,
  teacher_id text NOT NULL,
  school_id text NOT NULL,
  grade_group text NOT NULL,
  analysis_json text NOT NULL,
  prompt_count bigint DEFAULT 0,
  analyzed_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  UNIQUE(teacher_id, grade_group)
);
```

### `published_quizzes`

Published quiz content and source snapshots. Preserve grade/group/subject fields and text-encoded questions.

```sql
CREATE TABLE published_quizzes (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES users(id),
  school_id text NOT NULL REFERENCES schools(id),
  class_id text NOT NULL REFERENCES classes(id),
  grade bigint NOT NULL,
  group_name text NOT NULL,
  subject text NOT NULL,
  title text NOT NULL,
  questions text NOT NULL,
  quiz_number bigint NOT NULL,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  sources text,
  unit_id text
);
```

### `quiz_attempts`

Existing answers and score/total values. Preserve the one-attempt-per-quiz/student uniqueness.

```sql
CREATE TABLE quiz_attempts (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES published_quizzes(id),
  student_id text NOT NULL REFERENCES users(id),
  answers text NOT NULL,
  score bigint NOT NULL,
  total bigint NOT NULL,
  submitted_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  UNIQUE(quiz_id, student_id)
);
```

### `published_assignments`

Assignment definition, source snapshots, numbering, rubric, and auto-release setting.

```sql
CREATE TABLE published_assignments (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES users(id),
  school_id text NOT NULL REFERENCES schools(id),
  class_id text NOT NULL REFERENCES classes(id),
  grade bigint NOT NULL,
  group_name text NOT NULL,
  subject text NOT NULL,
  title text NOT NULL,
  instructions text NOT NULL,
  due_at bigint,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  assignment_type text NOT NULL DEFAULT 'comprehension',
  questions text,
  max_score bigint NOT NULL DEFAULT 100,
  rubric text,
  assignment_number bigint NOT NULL DEFAULT 1,
  auto_release bigint NOT NULL DEFAULT 0,
  sources text,
  unit_id text
);
```

### `assignment_submissions`

Existing student content, AI draft fields, approved results, and release flags. Do not split content or add answers.

```sql
CREATE TABLE assignment_submissions (
  id text PRIMARY KEY,
  assignment_id text NOT NULL REFERENCES published_assignments(id),
  student_id text NOT NULL REFERENCES users(id),
  content text NOT NULL,
  score bigint,
  feedback text,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','graded')),
  submitted_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  graded_at bigint,
  ai_score bigint,
  ai_feedback text,
  grading_method text,
  released bigint NOT NULL DEFAULT 0,
  grading_error text,
  grading_attempts bigint NOT NULL DEFAULT 0,
  question_breakdown text,
  UNIQUE(assignment_id, student_id)
);
```

### `bulk_grading_sessions`

Existing batch grading state, counters, and optional assignment association.

```sql
CREATE TABLE bulk_grading_sessions (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES users(id),
  assignment_id text REFERENCES published_assignments(id),
  title text NOT NULL,
  rubric text NOT NULL,
  max_score bigint NOT NULL DEFAULT 100,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','completed','error')),
  total_docs bigint NOT NULL DEFAULT 0,
  graded_docs bigint NOT NULL DEFAULT 0,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  completed_at bigint
);
```

### `bulk_grading_documents`

Existing extracted inputs and grading results. Preserve percentage and floating-point score representation.

```sql
CREATE TABLE bulk_grading_documents (
  id text PRIMARY KEY,
  session_id text NOT NULL REFERENCES bulk_grading_sessions(id) ON DELETE CASCADE,
  filename text NOT NULL,
  student_name text,
  content_text text NOT NULL,
  ai_score double precision,
  ai_feedback text,
  per_question_scores text,
  percentage double precision,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','grading','graded','error')),
  error_message text,
  graded_at bigint,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  low_confidence bigint NOT NULL DEFAULT 0
);
```

### `schema_meta`

Existing content rebuild metadata. Preserve it separately from the future migration tool ledger.

```sql
CREATE TABLE schema_meta (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);
```

## 4. Existing explicit indexes

Preserve all named indexes below. Primary keys and UNIQUE constraints create their own indexes; SQLite's internal autoindex names are not part of the application contract.

```sql
CREATE INDEX IF NOT EXISTS idx_prompt_logs_user ON prompt_logs(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_prompt_logs_school ON prompt_logs(school_id, created_at);
CREATE INDEX IF NOT EXISTS idx_prompt_logs_agent ON prompt_logs(agent, created_at);
CREATE INDEX IF NOT EXISTS idx_users_school ON users(school_id, role);
CREATE INDEX IF NOT EXISTS idx_pdf_chunks_grade ON pdf_chunks(grade, subject);
CREATE INDEX IF NOT EXISTS idx_toc_items ON toc_items(grade, subject);
CREATE INDEX IF NOT EXISTS idx_published_quizzes_class ON published_quizzes(school_id, grade, group_name, subject);
CREATE INDEX IF NOT EXISTS idx_published_assignments_class ON published_assignments(school_id, grade, group_name, subject);
CREATE INDEX IF NOT EXISTS idx_bulk_sessions_teacher ON bulk_grading_sessions(teacher_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bulk_docs_session ON bulk_grading_documents(session_id, status);
CREATE INDEX IF NOT EXISTS idx_toc_items_discipline ON toc_items(grade, subject, discipline);
CREATE INDEX IF NOT EXISTS idx_toc_items_parent ON toc_items(parent_id);
CREATE INDEX IF NOT EXISTS idx_pdf_chunks_discipline ON pdf_chunks(grade, subject, discipline);
CREATE INDEX IF NOT EXISTS idx_pdf_chunks_unit ON pdf_chunks(unit_id);
```

## 5. Full-text search: the one derived-schema replacement

`pdf_chunks_fts` is an FTS5 virtual table over `pdf_chunks`, not a second set of authoritative textbook records. PostgreSQL cannot reproduce FTS5/SQLite `rowid` directly. Keep `pdf_chunks` unchanged and build a separate expression index over the same three text fields:

```sql
CREATE INDEX idx_pdf_chunks_search ON pdf_chunks USING GIN (
  to_tsvector('spanish'::regconfig,
    content || ' ' || subject || ' ' || book_title)
);
```

Port search queries to the same indexed expression and an appropriate PostgreSQL tsquery constructor. Continue filtering with existing grade, school_type, subject, discipline, and unit_id fields; return existing IDs and citation fields. Do not import SQLite rowids or add a generated search column to the compatibility table. No FTS shadow tables are imported.

Spanish stemming, tokenization, ranking, and query syntax differ from FTS5. This replacement requires retrieval checks using representative existing textbook questions; an index definition alone cannot guarantee identical search results. Keep the current school's access rules in the backend; this index does not create private textbook isolation absent from the legacy model.

## 6. Known source details that must remain visible

- `users` retains `school_id`, `role`, `grade`, `group_name`, and `school_type`. No `school_memberships` or `class_enrollments` table is required for the initial database move.
- Only `users.grade` has the current grade CHECK. Do not apply it to every grade column. Likewise, invitation roles and assignment types do not gain new CHECK constraints.
- `class_notes.class_id`/`teacher_id`, `prompt_limits.school_id`, `pedagogy_cache` IDs, TOC parent IDs, and unit IDs have no declared source FKs. Preserve that baseline rather than claiming these relationships are database-enforced.
- `concepts`, `questions`, `answers`, `sources`, `analysis_json`, `question_breakdown`, and `per_question_scores` remain text wherever present. Preserve their actual serialized contents and NULLs.
- `assignment_submissions.content` remains the existing text/serialized Q&A payload. Preserve draft AI fields separately from approved score/feedback and the integer `released` flag; do not add a release CHECK during this move.
- Preserve `bulk_grading_documents.percentage`, `pdf_chunks.page_approx`, `pedagogy_cache.grade_group`, all existing filenames, and denormalized curriculum/class fields.
- The only declared delete cascades are note → note attachments and bulk grading session → bulk grading documents. Do not add cascades for users, sessions, or academic records.
- The historical `users_hs_migration` rebuild in `client.ts` omits the `school_id` and `created_by` foreign keys that fresh `users` creation declares. The SQL above follows fresh initialization. If the deployed database followed that rebuild, check those references before introducing the fresh-schema FKs; unresolved differences must be handled explicitly, not by silently dropping records. The temporary rebuild table is not an application table to migrate.
- `schema_meta` is content rebuild state, not a schema migration ledger. Preserve its records and introduce the selected migration tool's bookkeeping separately.
- SQLite startup routines also repair certain released grades and renumber assignments. Do not automatically run new repair/renumbering passes during the copy; preserve the selected source snapshot's values. Port necessary ongoing application behavior separately.

## 7. New tables — additive, without changing existing schemas

These new tables remain part of the target design. Create them in separate additive migrations alongside the unchanged 20-table baseline. They may use PostgreSQL-native types because they have no existing SQLite representation to preserve.

For **this section only**, columns are NOT NULL unless marked `?`; `created_at` and `updated_at` default to `now()`. The application updates `updated_at` explicitly. IDs remain application-generated text. Foreign keys use default NO ACTION unless specified. New constraints apply only to these new tables, never retroactively to legacy tables.

### `school_memberships`

```text
school_id       text FK schools.id
user_id         text FK users.id
role            text CHECK in ('estudiante', 'docente', 'admin')
grade           integer? CHECK NULL or in (6, 7, 8, 10, 11, 12)
group_name      text?
school_type     text default 'secundaria'
is_active       boolean default true
created_at      timestamptz
updated_at      timestamptz
PK (school_id, user_id)
```

Index `(user_id, school_id)` and `(school_id, role, grade, group_name)`. Backfill one membership per existing user without removing or changing `users.school_id`, `role`, `grade`, `group_name`, or `school_type`. Existing user fields remain authoritative during the compatibility move. When enabling membership-based authorization, coordinate writes to the legacy primary-school fields and corresponding membership in one transaction. Do not enable multiple-school behavior implicitly or allow two conflicting sources of permission truth.

### `class_enrollments`

```text
school_id       text FK schools.id
class_id        text FK classes.id
student_id      text FK users.id
is_active       boolean default true
enrolled_at     timestamptz default now()
PK (school_id, class_id, student_id)
FK (school_id, student_id) -> school_memberships(school_id, user_id)
```

Index `(school_id, student_id, is_active, class_id)`. Seed the retained student/class associations from current school/grade/group rules. The backend checks that the class belongs to this school and the membership is an active student; no new composite unique key or FK is imposed on `classes`. Switch reads to explicit enrollment only after backfilling and checking that existing access is preserved. Existing attempts/submissions gain no new enrollment FK.

### `files`

```text
id                  text PK
school_id           text? FK schools.id
uploaded_by         text? FK users.id
storage_provider    text default 'r2'
bucket              text
object_key          text
original_filename   text
mime_type           text
size_bytes          bigint? CHECK >= 0
sha256              text?
status              text default 'pending' CHECK in ('pending', 'ready', 'failed', 'deleted')
created_at          timestamptz
uploaded_at         timestamptz?
UQ (storage_provider, bucket, object_key)
```

Index `(school_id, created_at)` and partial `(created_at) WHERE status = 'pending'`. CHECK that ready objects have verified size and upload timestamp. Use immutable server-generated keys; no signed URLs or credentials in rows. NULL school denotes a shared catalog asset and requires privileged catalog authorization, not public download access. The backend checks school/uploader ownership and object state.

### `note_file_objects` — R2 links alongside legacy note attachments

```text
id                  text PK
note_id             text FK class_notes.id ON DELETE CASCADE
file_id             text FK files.id
legacy_attachment_id text? UQ FK class_note_files.id
created_at          timestamptz
UQ (note_id, file_id)
```

Index `(file_id)`. Imported attachments keep their complete `class_note_files` rows, including `file_data`, and receive a link here after upload verification. New R2 attachments can use this table directly without inserting empty/fake base64 into the legacy NOT NULL column. The API merges attachment representations and suppresses the duplicate legacy entry when an R2 link exists; existing attachment IDs remain stable at the API boundary. Check that any legacy link belongs to the same note and that file school scope matches the note's class. Link deletion does not delete the R2 object.

### `textbooks`

```text
id              text PK
school_id       text? FK schools.id
title           text
grade           integer CHECK in (6, 7, 8, 10, 11, 12)
school_type     text default 'secundaria'
subject         text?
is_active       boolean default true
created_at      timestamptz
```

Index `(school_id, school_type, grade, is_active)`. NULL school means shared curriculum, otherwise private to that school. Preserve legacy textbook metadata on chunks/TOC; this new catalog does not replace those columns. Scope must not silently change after content is referenced.

### `textbook_versions`

```text
id                  text PK
textbook_id         text FK textbooks.id
version_number      integer CHECK > 0
source_file_id      text? FK files.id
source_filename     text
content_sha256      text?
status              text default 'pending' CHECK in ('pending', 'processing', 'ready', 'failed')
is_current          boolean default false
created_at          timestamptz
processed_at        timestamptz?
UQ (textbook_id, version_number)
```

Partial unique index `(textbook_id) WHERE is_current`; CHECK `NOT is_current OR status = 'ready'`. Switch the current version transactionally. A source file can be missing for retained extracted content, in which case original download is unavailable. For new ingestion require a ready file matching the book's access scope. Preserve older versions and citation snapshots; do not mutate published content in place.

### `textbook_version_chunks`

```text
textbook_version_id text FK textbook_versions.id
chunk_id            text FK pdf_chunks.id
PK (textbook_version_id, chunk_id)
UQ (chunk_id)
```

### `textbook_version_toc_items`

```text
textbook_version_id text FK textbook_versions.id
toc_item_id         text FK toc_items.id
PK (textbook_version_id, toc_item_id)
UQ (toc_item_id)
```

These two mapping tables associate legacy content with a version **without adding columns to `pdf_chunks` or `toc_items`**. Each content row belongs to at most one version, avoiding accidental shared/private scope overlap. New versions create new content rows; old IDs and citations remain intact. Backend ingestion checks that chunk/unit/parent links stay within the intended version and that copied metadata remains consistent. Existing unlinked content remains available under legacy retrieval rules during backfill; enable version/private-content retrieval only after all relevant rows have mappings. Once enabled, retrieval must use the access-checked mappings without an unscoped fallback that could expose private content.

### `background_jobs`

```text
id                  text PK
school_id           text? FK schools.id
requested_by        text FK users.id
type                text CHECK in ('textbook_ingestion', 'bulk_grading', 'submission_grading')
textbook_version_id text? FK textbook_versions.id
bulk_session_id     text? FK bulk_grading_sessions.id
submission_id       text? FK assignment_submissions.id
idempotency_key     text
payload             jsonb default '{}'::jsonb CHECK jsonb_typeof(payload) = 'object'
status              text default 'queued' CHECK in ('queued', 'running', 'succeeded', 'failed')
attempts            integer default 0 CHECK >= 0
max_attempts        integer default 3 CHECK > 0
available_at        timestamptz default now()
lease_owner         text?
lease_expires_at    timestamptz?
execution_provider  text?
execution_run_id    text?
progress_current    integer default 0 CHECK >= 0
progress_total      integer? CHECK >= 0
result              jsonb? CHECK NULL or jsonb_typeof(result) = 'object'
error_code          text?
error_message       text?
created_at          timestamptz
started_at          timestamptz?
finished_at         timestamptz?
updated_at          timestamptz
```

- On PostgreSQL 15+, use `UNIQUE NULLS NOT DISTINCT (school_id, requested_by, type, idempotency_key)` **on this new table only**. Preserve ordinary NULL-distinct uniqueness on legacy tables. Return the existing job for the same key/request; reject key reuse for different work.
- CHECK exactly the target appropriate to `type` is populated; other targets are NULL. Bulk/submission jobs require a school. CHECK `attempts <= max_attempts`, progress does not exceed a known total, lease owner/expiry are paired, and terminal states have `finished_at` while nonterminal states do not.
- Index `(available_at, created_at) WHERE status = 'queued'`, `(lease_expires_at) WHERE status = 'running'`, `(school_id, requested_by, created_at)`, and the three target columns.
- Backend authorization follows existing target → assignment/class/teacher → school relationships. Existing grading tables do not receive new school columns or composite constraints. Workers recheck scope and must not overwrite released grades or results for a subsequently changed submission.
- For a PostgreSQL-backed queue, claim atomically with row locks/`SKIP LOCKED`, increment attempts, set/renew expiring leases, and recover abandoned attempts. Completion must match the current lease/attempt. Persist results idempotently.
- For managed Render execution, use provider/run IDs and a reconciliation path for persisted-but-undispatched jobs or missing acknowledgements; deduplicate external dispatch by application job ID. Lease fields can remain NULL. The Render execution product remains an implementation choice.
- Payloads contain options and references, not file bytes or secrets. Retrying a job must not duplicate publication; provider calls can still incur duplicate charges after ambiguous failures.

New table constraints prevent some invalid new records; they do not retroactively guarantee integrity or school isolation across unchanged legacy tables. Cross-table ownership and readiness checks remain explicit backend responsibilities.

R2, jobs, memberships, and catalog additions can be implemented within the same overall platform migration. Keeping their migrations separate makes the compatibility import independently verifiable; it does not remove these features from the design. No dual-write deployment is required.


## 8. Practical implementation steps

1. Put the table definitions and existing indexes into ordered PostgreSQL migrations; select a driver and centralize SQLite-to-PostgreSQL query adaptations.
2. Create an empty PostgreSQL database and run those migrations. The baseline migrations have been tested against disposable local PostgreSQL; deployed data and Render still require separate validation.
3. Snapshot retained SQLite data. Compare its `sqlite_schema`, `PRAGMA table_info`, `foreign_key_list`, and indexes against the source baseline, including the historical users-table difference above.
4. Import by explicit column lists in dependency order, preserving IDs and values. Insert creators before users that reference them, or use a deliberate two-pass import for the nullable `created_by` self-reference. No database-wide business-data cleanup is part of the copy.
5. Compare table row counts, IDs, NULLs, raw text/JSON payloads, flags, timestamps, score/percentage fields, and foreign-key relationships for retained records. Use a transaction so failed imports do not leave a partially populated target.
6. Adapt `?` placeholders, SQLite-specific functions/upserts, FTS queries, and driver return types behind the data-access layer. Check login, teacher/student access, assignments, quiz attempts, grading/release, notes/attachments, and representative textbook retrieval.
7. Add the section 7 tables with separate additive migrations, backfill their links, and enable R2, jobs, catalog/version access, and explicit memberships in coordinated steps. Keep every existing table definition and the frontend API contract intact.

The schema match reduces migration risk; it does not make SQLite SQL, drivers, or full-text behavior interchangeable with PostgreSQL.
