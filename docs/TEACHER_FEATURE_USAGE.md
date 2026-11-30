# Teacher feature usage (#114)

Status: stacked on the teacher assistant work; deployment and maintainer review pending.

Brian approved school administrators seeing only their own school, and automatic deletion of raw events after 30 days. There is no cross-school dashboard or permission. This stream is separate from prompt-log analytics.

## What is counted

| Feature | Browser measurement | Successful server measurement |
| --- | --- | --- |
| Assessment creation | Attempt to generate or publish an assignment/quiz | Generation and publication counted separately |
| Grading review | Opening an assignment review page | None |
| Grade release | Attempt to confirm/release an individual submission | Individual confirmation, released manual update, or a nonempty bulk release |
| Trends | Opening the trends page | None |
| Teaching analysis | Attempt to refresh analysis | Refresh with at least one analyzed prompt |
| Textbook exercises | Reserved catalog pair; no current producer | Reserved catalog pair; no current producer |
| AI assistant | Opening `/docente/ia` and sending a message | A turn accepted by `POST /api/teacher/assistant` (200 or 202) |
| Draft review | Opening a draft in a creation wizard (`?draft=`) | None; publishing it counts as assessment creation |
| Lesson plans | Opening `/docente/lecciones` and asking for a plan | A plan generated and saved by `POST /api/teacher/lessons` |
| Teacher files | Attempt to upload a file | A file stored by `POST /api/teacher/files` |
| Calendar | Opening the teacher calendar | None |

The complete allowlist and route mapping live in `shared/featureUsage.ts`. Features without a supported flow produce no events. An attempted action includes requests that later fail validation. Generation, creation and release counts measure operations, not individual teachers, students or papers. Bulk release counts one operation, not its number of submissions. Repeated deliberate actions count separately.

Server measurements are written only after a successful response and completed primary transaction. Failed telemetry writes do not turn a successful teacher operation into a failure. This is best-effort instrumentation, not an audit log or a billing source. Browser events can be lost through network failure, offline use, navigation, concurrency limits or rate limiting; attempted and successful totals need not match.

## Data and privacy boundary

Each stored row contains only authenticated school ID, random event UUID, server-derived teacher role, fixed feature/action/origin and server timestamp. No user IDs, names, prompts, answers, scores, files, resource IDs, URLs, free text or arbitrary metadata are stored. The ingestion rate limit is keyed by client IP only (600 per minute, shared by a school's teachers); no user ID is used in it. Counts are school-level aggregates and must not be described as anonymous individual-user analytics.

`POST /api/usage/events` requires an active teacher session. Exact payload:

```json
{"events":[{"id":"11111111-1111-4111-8111-111111111111","feature":"trends","action":"view"}]}
```

One to 20 events, 16 KiB maximum, 60 requests per minute per account. Unknown fields, invalid UUIDs, unknown features/actions and browser claims of server completion are rejected. School, role and timestamps cannot be supplied. The `(school_id,event_id)` primary key deduplicates retries within the retained window, including concurrent inserts; identical UUIDs in different schools remain independent. Valid batches are transactional.

The browser sends at most eight simultaneous requests, aborts each attempt after 1.2 seconds, and retries transient failure once with the same event ID and captured token. An account change stops retries. There is no persistent queue or event storage. Tracking uses its own fetch path so authorization or transport failures do not trigger primary-action error reporting or logout.

`GET /api/admin/feature-usage?days=7&feature=trends` requires an active school admin session and derives school from that session. Allowed days are 1–30; the effective interval is capped by configured retention. Feature is optional. Unknown query fields are rejected, including supplied school scope. Responses contain only grouped feature/action/origin counts and daily/origin counts, plus interval, retention and timezone. One grouped query supplies both sets of totals. Future or expired events are excluded. Calendar days use America/Mexico_City; the rolling retention boundary can make the oldest calendar day partial.

The dashboard is `/admin/uso-docente`, accessible through **Uso docente**. Its cache key includes the current school and account. Period and feature filters query the API; origin filters the returned aggregates locally. Empty and retry states use the existing components, styling and Spanish-first translations.

## Retention and deployment

`FEATURE_USAGE_RETENTION_DAYS` defaults to 30 and accepts integers 1–30. Values above 30 fail startup; increasing this approved ceiling requires a policy/code change. Cleanup deletes events at or before the rolling cutoff at startup, every five minutes, and before ingest/report requests. Deletion therefore occurs on the next successful cleanup after expiry, normally within five minutes while the backend is running. Cleanup failures emit only a generic operational message. Reports never include expired rows. No long-term rollups are stored. Backup retention is a separate operational policy; restoring a backup requires cleanup before serving it.

Both SQLite initialization and PostgreSQL migration `027_feature_usage` create the table, school/time and expiry indexes. The SQLite snapshot importer includes the table and verifies composite keys. `027` is a placeholder: give it the next free number on staging right before merging, because the runner rejects a history that isn't a prefix of the sorted files. Deploy the paired migration explicitly using `docs/POSTGRES_OPERATIONS.md` before starting this version against PostgreSQL. Do not change applied historical migrations. Rollback drops the new table and its collected metrics.

MSW demo handlers implement the same catalog, school scoping and content rejection, with bounded memory only; data resets on full reload. Successful mock teacher responses feed the same completion catalog. Demo counts are not production statistics.

## Review and validation

Automated coverage includes rejected roles/content/scope, body and batch limits, per-account abuse limits, deduplication, school isolation, retention boundaries, successful server actions and telemetry failure during publication. The PostgreSQL suite covers migration/schema parity, actual runtime ingestion/aggregation/expiry, and verified SQLite transfer with a usage row. Browser tests cover desktop/mobile filters, keyboard use and axe checks; the real backend classroom journey verifies created/released server counts alongside browser attempts.

Screenshots: `docs/screenshots/teacher-usage-1440.png` and `teacher-usage-375.png`. Refresh them with `UPDATE_DOC_SCREENSHOTS=1 npx playwright test e2e/feature-usage.spec.ts` in `web/`.

Small additive hooks touch `TrendsPage.tsx`, `ReviewPage.tsx`, `TeacherAssistantPage.tsx`, `LessonsPage.tsx` and `useAssessmentDraft.ts`. An assistant message resent with the same `clientMessageId` returns the saved turn and counts again on the server; that overcounts retries slightly.

Validation completed 2026-11-01:

- Backend typecheck; full suite: 268 passed, 4 PostgreSQL-dependent tests skipped in the SQLite run.
- Separate disposable PostgreSQL 15 suite: all 13 passed, including migrations up/down, every new CHECK constraint, runtime workflows and SQLite import.
- Web typecheck and lint: passed. Production browser/Worker build with a local API URL: passed.
- Vitest: 162 passed across 19 files.
- Full Playwright mock suite: 39 passed with two workers, including desktop/mobile usage-dashboard checks and axe.
- Real-backend classroom journey: passed, including server creation/release aggregates and browser attempts.
- Both usage screenshots visually inspected. Whitespace diff checks passed. Original calendar checkout and the separate UI worktree preserved.

The first local PostgreSQL attempt used an unsupported installed version (14) and was stopped; the successful run used a fresh PostgreSQL 15 Docker container. Lint was rerun after Playwright finished writing trace artifacts and passed. No real database, deployed service, commit, push or PR was changed.
