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
| `WEB_SEARCH_ENGINE` | Optional. The OpenRouter web search engine for the student chatbot's library and open-web answers: `exa` (default), `auto`, `native`, `firecrawl`, `parallel` or `perplexity`. See [Academic sources](../docs/STUDENT_ASSISTANT.md#academic-sources). |
| `WEB_SEARCH_MAX_RESULTS` | Optional. Results per web search, 1 to 10 (default 5). Each one is read by the model, so fewer keep answers cheaper. |
| `WEB_SEARCH_COUNTRY` | Optional. The country web searches are localized to (default `MX`), or `none`. |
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
| `bun run eval:assistant` | Opt-in: run about 27 teacher and 13 student requests, Spanish and English, through both assistants against the real model. Needs a seeded local backend running with `OPENROUTER_API_KEY`. Never point it at staging |
| `bun run seed` | Create a real school and admin (needs `ADMIN_PASSWORD`) |
| `bun run import-indices` | Re-import the curriculum indexes from `indices/` |
| `bun run ingest` | OCR source PDFs into textbook text (needs the PDFs plus `pdfinfo`, `pdftoppm` and `tesseract`) |
| `bun run db:check` / `db:status` / `db:migrate` | PostgreSQL connection check, migration status, apply migrations |
| `bun run db:preflight-sqlite` / `db:import-sqlite` / `db:verify-sqlite` | Copy a SQLite database into PostgreSQL (see [docs/POSTGRES_OPERATIONS.md](../docs/POSTGRES_OPERATIONS.md)) |
| `bun run setup:staging` | One-time staging initialization (see [docs/STAGING_SETUP.md](docs/STAGING_SETUP.md)) |
| `bun run seed:open` | Adds the shared open@ test accounts to the staging demo school (see [docs/STAGING_SETUP.md](docs/STAGING_SETUP.md)) |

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

When the text doesn't cover a question, the agent says so instead of guessing. No answer comes from the model's own general knowledge.

The student assistant's answers go one step further: when the textbooks don't answer and the student turned on "Allow academic sources", the model searches the web through OpenRouter, first only the [source of truth library](../docs/STUDENT_ASSISTANT.md#source-of-truth-library) sites for the question's topic, then the open web. Every web source is shown as a link, and anything outside the library is marked unverified. See [Academic sources](../docs/STUDENT_ASSISTANT.md#academic-sources).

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

- **Every request** writes one `http.request` line: info below 400, warn for 4xx, error for 5xx. CORS preflights and healthy `/health` / `/ready` probes are debug only. Paths longer than 200 characters are cut.
- **Request ids.** The web client sends `X-Request-Id` and the API echoes it back. The 8-character "código" a user sees on a server error is the start of that id: search the logs for it to find the request and any `http.unhandled` line with the cause.
- **Lines inside a request inherit its id**, so a service-level warning sits next to the access line it belongs to.
- **Field conventions.** `reason` is always a short code (`wrong_password`, `lease_lost`); `errorClass` is the thrown error's class (`SyntaxError`, `GradeParseError`); `detail` is a validator or provider message written by us, never user text; `error` is a full summary (class, message with quoted fragments removed, a few stack frames, and its `cause`).
- **Events beyond `http.request`, by area:**

  **Requests and startup**

  | Event | Level | Meaning |
  |---|---|---|
  | `http.unhandled` | error | An error reached the global handler; carries the error and stack. |
  | `cors.rejected`, `cors.rejected_suppressed` | warn | A browser origin was refused, once per origin, up to 100 origins; after that one `suppressed` line. Add a real origin to `ALLOWED_ORIGINS`. |
  | `ratelimit.blocked` | warn | A client IP hit a rate limit (`scope`, `bucket`: ip, ip_failures, ip_identity or in_flight, `ip`, `limit`, `windowSeconds`, `retryAfterSeconds`), once per bucket per window. Never the email or user behind an identity bucket. See [Rate limits](#rate-limits). |
  | `record.hidden` | info | A user hid (deleted) an item: `entity`, `recordId`, `userId`, `schoolId`, and `childRows` per table saved with it. See [Hiding instead of deleting](#hiding-instead-of-deleting). |
  | `record.restored`, `record.restore_refused` | info, warn | An operator restored a hidden item (`entity`, `recordId`, `restoredBy`, `childRows`, and `overFileLimit` when a restored file put its owner over the limit), or the restore refused (`reason`: `conflict` or `missing_parent`) and changed nothing. |
  | `record.purged`, `record.purge_failed` | info, error | The retention job deleted hidden items (`entity`, `count`, `reason`: `retention` past `HIDDEN_RETENTION_DAYS`, or `expired` for a student attachment past its own expiry), or failed. |
  | `ratelimit.proxy_untrusted` | warn | Startup on a deployed server (`NODE_ENV=production` or `RENDER_GIT_COMMIT` set) without `TRUST_PROXY=1`: every client shares the proxy's IP and so one rate-limit bucket. |
  | `server.started`, `db.ready`, `ai.not_configured` | info, info, warn | Startup: port, branch, commit, and whether an AI key is set. |
  | `logger.invalid_level` | warn | `LOG_LEVEL` held an unknown value; info is used instead. Logged once. |
  | `db.quarantined`, `db.quarantine_failed`, `db.started_empty`, `db.repaired_invisible_grades` | error, error, error, warn | SQLite recovery at startup. |
  | `curriculum.import_started`, `curriculum.imported`, `content.chunks_imported`, `content.chunks_bound`, `content.chunks_missing`, `content.fts_rebuild_failed` | info or warn | Curriculum and textbook content loading. |
  | `process.uncaught`, `process.pdf_font_error_ignored` | error, warn | The cause of a crash (`kind` exception or rejection), written just before the process exits even when `LOG_LEVEL=silent` / a harmless pdf.js font error was ignored. |
  | `data.parse_failed` | warn | A stored JSON column could not be read (table, row id, error class); the page used a fallback. |

  **Sign-in and accounts**

  | Event | Level | Meaning |
  |---|---|---|
  | `auth.oauth_failed` | info (`oauth_denied`), warn, error (configuration and provider failures) | Google sign-in failed; `code` matches the `oauth_error` the browser received. |
  | `auth.login_failed`, `auth.register_failed`, `auth.password_change_failed` | info | Why a password login, registration or password change was refused (`reason`, user id when known). The access line already marks it as a 4xx warning. See [Sign-in security](#sign-in-security). |
  | `usage.cleanup_failed` | error | Deleting expired feature usage events failed. |

  **AI and search**

  | Event | Level | Meaning |
  |---|---|---|
  | `ai.retry` / `ai.failed` | warn / error | The AI provider was retried / gave up (model, attempts, status, provider code, `errorClass` for network failures). |
  | `ai.call` | debug | A successful AI call (model, attempts, ms, tokens). |
  | `ai.schema_unsupported` | warn | No provider supports the requested JSON schema; the call was retried without it. |
  | `search.expand_fallback` | warn | Query expansion or translation failed; the raw text was used instead. |
  | `rag.search_failed` | warn | A SQLite search strategy errored and returned no passages. |
  | `answer.sourced` | info | One per student or teacher answer (`audience`): which step answered (`answeredBy`: `textbook`, `library`, `external`, or null when nothing did), the steps `tried`, the library `topics` (one or two, or `general`), `allowExternal`, whether a `section` was open, the textbook verdict, confidence and `textbookQuote` (`found`, `missing`, `not_in_passages`), `textbookPassages` (0 means the textbook answer call was skipped), the `failedTiers` whose search errored, the number of sources and of `unverified` ones, agent, grade, ms. Never the question, the answer or the links. |
  | `answer.web_check` | info | Each library or open-web answer: `tier`, whether it was `used`, the `reason` (`ok`, `no_confidence` (used anyway), `confidence_zero`, `no_citations`, `empty_answer`), the reply `format` (`json`, `embedded_json`, `salvaged_json`, `broken_json`, `text`), the model's `confidence` and the number of `citations`. |
  | `answer.tier_failed` | warn | A library or open-web search failed (`tier`, `errorClass`). The flow moves on. If nothing answers and the open-web search itself failed, the student gets a retryable error rather than "no source"; a library failure followed by an open-web search that found nothing is "no source". |
  | `answer.quote_matched_short` | info | A textbook answer's quote under five words counted because it is in the passages: a formula, or one of their sentences whole (`chars`, `formula`; never the quote). |
  | `web_search.call`, `web_search.no_citations`, `web_search.location_rejected` | info, warn, warn | A web search ran (`scope` library or external, `engine`, how many sites were allowed, `citations`, tokens, ms) / the model answered without citing any page, which counts as not found / OpenRouter refused the location as a bad request, so the search was retried once without it (provider code and message). Other bad requests are not retried. |
  | `source_library.loaded`, `source_library.line_skipped`, `source_library.unreadable` | info, warn, error | The [source of truth library](../docs/STUDENT_ASSISTANT.md#source-of-truth-library) was read (topic count, unique domains, skipped lines, and the domain count of each topic) / a line in a topic file was skipped (topic, line number, `invalid` or `duplicate`) / a topic file couldn't be read, so that topic is empty. The open-web blocklist logs the same way, as topic `blocklist`. |
  | `student.agent_failed`, `teacher.agent_failed` | error | An AI agent request failed (agent, prompt length, error). User and school are on the access line. |
  | `student.study_failed` | error | Creating a study item failed unexpectedly (`kind`, error). |
  | `student_assistant.crisis` | warn | A crisis was detected (self-harm, danger, abuse) and the student got the fixed help-line reply. `detectedBy`: `classifier`, or `phrases` when the classifier was down. Turn id only, never the message. |
  | `student_assistant.scope_check_failed` | warn | The scope classifier failed (`turnId`, `onWorkPage`, `errorClass`; never the message). Crisis detection fell back to phrases; off a work page the turn fails closed as `scope_unavailable`. |
  | `student_assistant.scope_open_allowed` | info | A request to open the student's own work was refused by the classifier and allowed because it names one of their titles (turn id only). |
  | `student_assistant.open_only_refused` | info | A turn allowed only to open the student's own work had no open action left, or the resolver asked a question instead, so it stayed refused (`turnId`, `resolved`: `actions` or `clarify`). |
  | `assistant.published_copied` | info | A teacher asked to change a published assessment; the edit went into a new draft copy (`kind`). |
  | `assistant.published_copy_failed` | warn | Making that draft copy failed (`kind`, the draft error `code`). Only `class_not_found` tells the teacher the class is gone; other codes are a save failure. |
  | `student_assistant.refusals_skipped` | info | Refused and crisis turns were left out of the history for a new question, so each question gets its own scope check (`turns` count only). |
  | `student_assistant.open_dropped` | info | The student resolver returned an "open" action for a message that doesn't ask to open anything; it was dropped (`intents`, and `becameAnswer` when the request turned into an answer). Never the message. |
  | `assistant.action_failed`, `assistant.turn_failed` | error | An assistant action failed unexpectedly (assistant, action id, intent, error class) / a turn's background work failed. |
  | `assistant.generation_failed` | error, or warn with the generator's `detail` | Creating material from the assistant failed. |
  | `assistant.hint_retry_failed` | warn | The stricter hint retry failed; the student got the generic hint. |
  | `assignments.generate_unparsed` | warn | A generated assignment wasn't valid JSON (`source` book or files, reply length, `looksLikeJson`, `looksTruncated`). |
  | `quizzes.publish_failed` | error | Saving a published quiz failed. |

  **Grading**

  | Event | Level | Meaning |
  |---|---|---|
  | `grading.file.started`, `grading.file.extracted` | debug | A grading job began / read its file (characters, low confidence, whether a rubric plan exists). |
  | `grading.file.graded`, `grading.file.superseded` | info | The background worker graded an uploaded file, or dropped its result because the rubric changed, the teacher took over, or the job's lease ran out (`reason: lease_lost`). Assignment and submission ids, `queueAttempt`, ms. |
  | `grading.file.needs_review` | info | The transcript was too uncertain to grade, so the file was left for the teacher. |
  | `grading.file.failed` | warn, error on the 3rd and last attempt | Automatic file grading failed at `loading`, `extraction`, `evaluation` or `saving` (`errorClass` only). Grading jobs run outside requests, so their lines use `requestId` = `grading-<submissionId>-a<attempt>`. |
  | `grading.worker_failed` | error | A worker's whole tick failed (usually the database); `worker` is `submission-grading` or `mass-grading`. |
  | `grading.retry_queued` | info | A teacher re-queued failed grading (assignment id, the submissions queued). |
  | `grading.submit_failed`, `grading.batch_item_failed` | warn | Grading a text submission on submit, or in the teacher's "grade with AI" batch, failed. `errorClass: GradeParseError` means the model's reply was unreadable; AI outages show as `ai.failed`. |
  | `grading.mass.identity` | info | How a scanned paper's student was identified (confidence, whether a name and a roster match were found; never the name). |
  | `grading.mass.unmatched` | info | A teacher unmatched or reassigned a paper: its unreleased AI draft grade was deleted (`documentId`, `assignmentId`, `teacherId`); the scanned paper stays. |
  | `grading.mass.paper_failed` | info for an uncertain name or a duplicate, warn otherwise | A paper could not be matched automatically (`stage`, the saved `code`, `errorClass`). |
  | `rubric.grade_attempt_failed` | warn | One rubric grading attempt failed (stage, and `detail` for validation or `errorClass` otherwise). After two, the job's `grading.file.failed` follows. |
  | `rubric.plan_invalid`, `rubric.interpret_failed` | error, warn | A saved rubric plan could not be read / a teacher's rubric could not be interpreted (`detail`, never the rubric text). |
  | `document.parse_failed` | warn | A PDF, DOCX, text or image parser threw (file type, size and, for uploads and materials, the profile; never the filename). |
  | `file.extract_failed` | warn | Text could not be extracted from an uploaded file (file id, error code). |

  **Teacher reports and admin**

  | Event | Level | Meaning |
  |---|---|---|
  | `pedagogy.labels_empty`, `pedagogy.misconceptions_unparsed`, `pedagogy.prescription_failed` | warn | Part of the teacher's pedagogy report came back empty. |
  | `pedagogy.refresh_scope` | debug | How many prompts a pedagogy refresh found, and how many survived subject scoping. |
  | `admin.rebuild_fts_failed`, `admin.reimport_indices_failed`, `pedagogy.refresh_failed` | error | The cause behind those routes' 500 responses. |
- **Content stays out.** Log ids, statuses, durations and sizes only. Never prompts, answers, file contents, emails, names, tokens or query strings.
- Command-line scripts (`src/scripts/`) keep their plain console output.

## Rate limits

Every limit is keyed by the client's IP (`src/middleware/rateLimit.ts`). A whole school usually shares one IP, so limits are sized for a class, not one person. Counters live in memory: they reset on restart and aren't shared between instances. A blocked request gets `429 { errorCode: 'rate_limited' }` with a `Retry-After` header in seconds (exposed to the browser through CORS).

| Scope | Limit per IP | Applies to |
|---|---|---|
| `global` | 3,000 / minute | Every request. A backstop; the scopes below do the real work. |
| `login` | 100 **failed** / 15 min, and 10 **failed** for one email | `POST /api/auth/login` |
| `register` | 100 **failed** / 15 min, and 10 **failed** for one email | `POST /api/auth/register` |
| `password` | 100 **failed** / 15 min, and 10 **failed** for one user | `POST /api/auth/change-password` |
| `oauth` | 300 / 15 min | `GET /api/auth/google/start` |
| `ai` | 300 / minute | Assistants, agents, quiz/assignment/rubric/lesson generation, AI grading, mass-grading retry and regrade, pedagogy refresh |
| `upload` | 300 / minute | Student and teacher file uploads, assignment file submissions, rubric files, mass-grading papers, class note files |
| `write` | 30 / minute | Every `POST …/hide` (the app's deletes) |
| `feature-usage` | 600 / minute | `POST /api/usage/events` |

- **Failure-only scopes** count completed 4xx responses only. Correct sign-ins never use up a school's limit, and server errors (5xx) don't count, so an outage doesn't leave a school locked out afterwards. The per-email bucket means one student's typos lock out only that email from that IP.
- **Attempts in progress** on those scopes are capped at 30 per IP. That leaves room for a class signing in at once while bounding bursts of parallel guesses; a request over the cap gets `Retry-After: 1`.
- **Behind Render's proxy, set `TRUST_PROXY=1`.** Without it the socket IP is the proxy's and every client shares one bucket. Startup logs `ratelimit.proxy_untrusted` when deployed (`NODE_ENV=production` or Render's `RENDER_GIT_COMMIT` is set) without it.
- Per-account daily quotas (student prompts and uploads, teacher assistant messages) are separate usage caps and still apply.

## Hiding instead of deleting

Nothing a user deletes is removed straight away. Every "delete" is a `POST …/:id/hide` route that calls `hideRecord` (`src/services/hiddenRecords.ts`) and answers `{ id, hidden: true }`. In one transaction it copies the item and every row that belongs to it into `hidden_records`, one archive row per live row (`row_json`), then removes them from the live tables. Reads never see hidden items, so no query has to filter them.

| Kind (`entity`) | Route | Saved with it |
|---|---|---|
| `assignment` | `POST /api/teacher/assignments/:id/hide` | Submissions, their files, mass-grading sessions and papers |
| `quiz` | `POST /api/teacher/quizzes/:id/hide` | Student attempts |
| `mass_grading_paper` | `POST /api/teacher/mass-grading/papers/:id/hide` | Nothing (unmatched papers only) |
| `draft` | `POST /api/teacher/drafts/:id/hide` | Nothing (unpublished drafts only) |
| `lesson_plan` | `POST /api/teacher/lessons/:id/hide` | Nothing |
| `user_file` | `POST /api/teacher/files/:id/hide`, `POST /api/student/files/:id/hide` | Nothing |
| `class_note_file` | `POST /api/teacher/class-note-files/:id/hide` | Nothing |
| `study_item` | `POST /api/student/study/:id/hide` | Nothing |

- **One row per live row.** All archive rows of one hide share a `hide_id`; `row_order` 0 is the item, then its children in restore order (each row's parent before it). The database builds each row's JSON itself (`INSERT … SELECT`), so file contents never pass through the server and no single value grows with class size.
- **Only known tables.** `hideRecord` accepts an item only from its kind's table and children only from the five child tables (submissions, their files, mass-grading sessions and papers, quiz attempts), and a condition can't hold a second statement; restore re-inserts only into those tables.
- **Nothing slips past a hide.** On PostgreSQL every row is locked (`SELECT … FOR UPDATE`) before it is copied: a submission or quiz attempt arriving at that moment waits, then fails cleanly once the assignment or quiz is gone, so nothing is removed without being archived. SQLite has one writer, so it needs no lock.
- **Retention:** archive rows are purged `HIDDEN_RETENTION_DAYS` (default 30) after hiding, by a job that runs at startup and every 5 minutes. A hidden student chat attachment goes earlier, as soon as its own `expires_at` (upload + `STUDENT_FILE_DAYS`) passes, so its text is never kept longer than the 30 days the privacy notice promises.
- **Restore:** `bun run restore list [school-id]` lists recently hidden items, and `bun run restore <kind> <record-id> [--by <name>]` puts one back (`--by` defaults to the machine's user name and is logged). It re-inserts the item, then its children, one row at a time, and deletes the archive rows, in one transaction. It refuses, changing nothing, when something took the item's place while it was hidden (the same file uploaded again) or its class, user or assignment is gone. Restored assignments and quizzes are renumbered with their class. A restored file can put its owner over the file limit; the script warns rather than refuses. Columns added since the hide take their defaults; fields of removed columns are dropped. Restore works only until the purge.
- **What users are told:** the delete confirmations say support can recover the item for 30 days, and the student privacy notice (`privacyNotice.point5`) and privacy page say deleted items are kept up to 30 days, then erased.
- **Still real deletes:** sessions on logout, expired Google sign-in records, prompt-quota refunds, the 30-day feature-usage purge, expired student chat attachments (`STUDENT_FILE_DAYS`), curriculum reloads, and unmatching a mass-grading paper (only the unreleased AI draft grade goes; the scanned paper stays).
- There is no route to erase a single quiz attempt or delete a class.
- **Known, from before hiding existed:** a published draft keeps pointing at its assignment after the assignment is hidden, and old assistant chat turns keep the ids of hidden files (opening one gives a 404).

## Sign-in security

- **Login doesn't reveal which emails have accounts.** Every refusal takes one path: the password is checked against the account's hash, or a throwaway one (`DUMMY_PASSWORD_HASH`) when no active account matches, so a missing email costs the same bcrypt time as a wrong password and gets the same 401.
- **Registration answers a taken email exactly like a bad invite code** (400, same message). The log keeps the real `reason` (`email_taken` or `invalid_invite`), and the code isn't used up.
- **Login, registration and change-password bodies are capped at 8 KB** (413), checked before the rate limiter reads the email or bcrypt sees the password.

## Deploys

The staging API runs on Render from the `staging` branch (`bun run start`). Secrets live in Render's environment, never in the repo.

Teacher feature usage uses migration `027_feature_usage`, authenticated `POST /api/usage/events` and school-scoped `GET /api/admin/feature-usage`. Raw events expire after 30 days by default. See [the event contract and deployment notes](../docs/TEACHER_FEATURE_USAGE.md).
