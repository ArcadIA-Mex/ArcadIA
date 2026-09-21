# ArcadIA Migration Contract

Date: September 21, 2026

Status: Implementation plan. The migration is not yet implemented.

This is the engineering scope and handoff agreement for two engineers. It complements [the architecture decisions](ARCHITECTURE_DECISIONS.md). With little or no production data, build the target system directly and import only the records and content worth keeping. No extended audit phase, dual-write system, or elaborate migration program is required.

## 1. Delivery commitment

Ship the existing working product on:

- React DOM + TypeScript + Rsbuild, with a responsive client-rendered authenticated application.
- Cloudflare frontend hosting and an actually server-rendered public homepage.
- Bun + Hono on Render, retaining the existing authentication and product behavior.
- Render PostgreSQL for application records, textbook metadata, and searchable chunks.
- Private Cloudflare R2 storage for original textbooks and attachments.
- Render background execution for textbook ingestion and bulk grading.
- OpenRouter behind an internal AI adapter, preserving existing model selection unless deliberately changed.

Target: 4–6 calendar weeks for two full-time engineers; allow 6–8 if UI redesign or existing defects expand the work. This is a planning estimate, not a fixed delivery guarantee.

Out of scope: completing prototype features, changing AI providers, replacing authentication, native mobile applications, offline synchronization, a separate document/vector database, and AWS migration. Preserve the visual/product direction rather than adding a redesign project.

## 2. Ownership and handoffs

| Owner | Primary responsibility | Deliverable to the other engineer |
| --- | --- | --- |
| Engineer A | New `web/` frontend, browser API client, responsive screens, public SSR, Cloudflare deployment | Working screens against agreed request/response examples; frontend origin and build configuration |
| Engineer B | PostgreSQL, backend data access, R2, Render background execution, API deployment | Stable API behavior, local seed accounts, file/job interfaces, deployed API origin |
| Both | Integration, core workflow verification, cutover | One working student/teacher loop and a repeatable deployment |

Proposed repository placement: retain `backend/` and `e2e/`; add `web/` beside `expo/`. Keep `expo/` available until the replacement works. Shared request/response types, if needed, contain plain data types and do not import backend framework or database code.

Engineer A can build against example responses while Engineer B changes persistence. Agree on a changed endpoint's shape before implementing both sides; do not wait for the entire backend to finish.

## 3. Compatibility contract

### Browser and API

- Preserve existing `/api/auth`, `/api/student`, `/api/teacher`, and `/api/admin` routes used by working screens, including response shapes, status codes, and role behavior unless a change is recorded below.
- Retain bearer-token authentication for this migration. Replace the Expo-specific browser client/storage integration without introducing an unrelated authentication redesign.
- Preserve the existing JSON error convention (`{ "error": "..." }`) for existing endpoints. New errors may include a stable machine-readable code without removing the message.
- Configure the API origin by environment. No database, object-storage, or AI credentials belong in browser assets.
- Preserve the existing interactive AI response behavior; streaming is not a new prerequisite for shipping.
- Authorize access on the server using school scope and class membership. A client-supplied school or class ID is not proof of access.

### Persistence

- Implement the table definitions, relationships, and import mappings in [the PostgreSQL schema contract](POSTGRES_SCHEMA.md). It is the schema specification; executable migrations still need to be written.
- Preserve all existing SQLite table and column definitions through the PostgreSQL engine translations documented there. New membership, file, catalog/version, mapping, and job tables are additive; they must not replace or restructure existing tables.
- PostgreSQL becomes the sole live relational store after cutover. New routes and services use a data-access layer rather than embedding database-specific behavior throughout HTTP handlers.
- Store schema changes as ordered migrations. Run migrations explicitly during setup/deployment, not on every API or worker startup.
- Preserve identifiers, password hashes, relationships, stored representations, and released results for records selected for import. Backfill new membership/enrollment records without removing existing user school/role/cohort fields; coordinate authorization and write paths before enabling them.
- Keep textbook version, curriculum scope, chunk text, and source references together in the content model. Retrieval must respect both curriculum filters and shared/private access scope.
- Rebuild full-text indexes from imported content. Reuse existing extracted content where useful rather than requiring every PDF to be reprocessed.
- An empty or near-empty production database simplifies import; it is not permission to discard records. Keep a snapshot and identify retained versus disposable data before replacement.

### File access

- R2 owns file bytes; PostgreSQL owns object keys, ownership, access scope, and processing state.
- Upload and download authorization happens in the backend. Authorized direct browser transfers use temporary URLs.
- An upload completes only after the backend verifies the expected object and records the attachment/textbook association. Failed transfers do not leave a supposedly ready textbook.
- Copy retained base64 attachments and local source files to R2 and add object-reference records. Preserve existing attachment columns and payloads in the compatibility import; new R2 attachments use the new association table. Switch serving to verified R2 objects without changing the legacy table schema.

### Background execution

- The exact Render service remains an implementation choice: Workflows or a background worker with a durable queue. Select it when implementing jobs; either must satisfy this contract.
- Persist accepted work before acknowledging it. A restarted API, restarted worker, or closed browser must not lose the task.
- Jobs carry identifiers/object references, not full PDF bodies. Workers recheck relevant ownership and current state before modifying records.
- Bound concurrency and retries. Retrying must not duplicate textbook versions, submissions, or result publication, and must not overwrite a released grade.
- Persist progress and terminal errors. Failed work can be retried deliberately; a job cannot remain silently stuck forever.
- If using a database job queue, implement atomic claims, expiring leases, and recovery of abandoned jobs. If using managed execution, persist the mapping between the application job and the execution run.

### Proposed new interfaces

These are implementation targets, not claims about existing endpoints. Record final paths and shapes in the change log before the frontend depends on them.

| Operation | Minimum contract |
| --- | --- |
| Start upload | Authorized request returns an attachment/upload identifier, temporary upload URL, required headers, and expiry |
| Complete upload | Validates the uploaded object, associates it with the authorized record, and returns its state |
| Download file | Authorizes access and returns a temporary download URL and expiry |
| Submit ingestion or bulk grading | Returns HTTP 202 with `jobId` and `status` after durable acceptance |
| Read job | Returns `jobId`, `type`, `status`, progress if known, result reference on success, and safe error information on failure |

Application job states: `queued`, `running`, `succeeded`, `failed`. Automatic retries may return a job to `queued`; attempt counts and retry limits remain server-owned. Job reads and retries require authorization just like the underlying textbook or grading operation. A repeated submission with the same operation key should return the existing job rather than enqueue duplicate work.

### Public rendering

- The public homepage returns meaningful rendered HTML before browser JavaScript executes.
- Authenticated application routes remain client-rendered and work when opened directly or refreshed.
- Public caching never contains private user data. The homepage should not require a private database query merely to render public content.

## 4. Implementation checklist

### Step 1 — Start both workstreams (first day)

- [ ] Engineer A creates `web/` with React DOM, TypeScript, and Rsbuild; establishes navigation, API configuration, and the shared page layout.
- [ ] Engineer B creates the PostgreSQL connection/migration foundation matching existing SQLite tables, then adds the new tables separately and seeds two schools, teacher/student roles, and class memberships.
- [ ] Together choose one existing teacher-to-student workflow as the first integrated target and share its request/response examples.
- [ ] Confirm access to the target Render workspace, Cloudflare account, source textbooks, and existing OpenRouter credentials. Keep secrets out of Git.

Do this while beginning implementation; no separate discovery sprint is needed.

### Step 2 — Make one complete workflow run on PostgreSQL

- [ ] Engineer B ports authentication, memberships, classes, assignments, submissions, and draft/released result behavior needed by the chosen workflow.
- [ ] Engineer A implements login and the corresponding teacher/student screens against those endpoints.
- [ ] Verify: teacher publishes work → enrolled student sees and submits it → teacher reviews/releases feedback → student sees the released result.
- [ ] Verify that an unrelated school/user cannot read or mutate these records.

### Step 3 — Finish persistence and textbook retrieval

- [ ] Port the remaining live quiz, learning-agent, administrator, and supporting data paths to PostgreSQL.
- [ ] Import the three active textbooks' useful metadata/extracted content and preserve page references where available.
- [ ] Add PostgreSQL full-text indexes and retain grade, subject, discipline, and unit filtering.
- [ ] Check a few known textbook questions against expected sources, including private-content access restrictions.
- [ ] Remove SQLite from live API/worker execution paths. A one-time legacy importer may still read a snapshot.

### Step 4 — Move files to R2

- [ ] Implement the file-access adapter and private bucket configuration.
- [ ] Add authorized upload, completion, and download operations; connect the frontend's file controls.
- [ ] Move retained existing attachments and source PDFs; store object references in PostgreSQL.
- [ ] Verify upload/download, denied access, and interrupted upload behavior.

### Step 5 — Move heavy work to Render background execution

- [ ] Select the Render execution service and connect durable job submission/status.
- [ ] Move textbook extraction/import and bulk grading into background tasks sharing backend services.
- [ ] Keep interactive learning-agent requests on the API path.
- [ ] Add progress/error UI and a deliberate retry path for authorized users.
- [ ] Interrupt and retry one ingestion and one grading task; confirm recovery without duplicate results or grade publication.

### Step 6 — Finish the browser application and homepage

- [ ] Engineer A ports remaining working student, teacher, and administrator screens. Track prototypes separately rather than silently expanding scope.
- [ ] Replace native UI/file APIs with browser equivalents; check desktop and a narrow mobile viewport.
- [ ] Add actual homepage SSR and Cloudflare routing for assets, public content, and authenticated app routes.
- [ ] Confirm direct route loads, login/logout, expiry/error handling, and production API access.
- [ ] Engineer B helps complete frontend integration after the backend work is ready.

### Step 7 — Deploy and switch over

- [ ] Deploy the Render PostgreSQL/API/background services and Cloudflare frontend/R2 configuration with environment-specific credentials.
- [ ] Run migrations and seed only required initial records. Never point destructive test-seeding commands at the live database.
- [ ] Snapshot any existing database/files to be retained and perform the small final import. Briefly pause writes if needed; do not build dual writes.
- [ ] Run the core workflow checks below on the candidate deployment, then switch the production routing and repeat the short smoke check.
- [ ] Keep the previous deployment and data snapshot until the new system is stable. If new writes have occurred, preserve/reconcile them before reverting to an old database.
- [ ] Update `README.md` with actual local commands, required environment variables, deployments, and worker execution mode.
- [ ] Retire Expo deployment and legacy production SQLite/file dependencies after the replacement passes. Remove old code deliberately, not during the initial scaffold.

## 5. Completion criteria

The migration is done when all of these are true:

- [ ] Public homepage is server-rendered; the authenticated app uses React DOM and works on desktop/mobile browsers.
- [ ] Login and existing role flows work against the Render Bun + Hono API.
- [ ] A teacher/student assignment loop and a quiz loop succeed with correct draft/released visibility.
- [ ] The five working learning agents retrieve correctly scoped textbook content and call OpenRouter through the shared AI boundary.
- [ ] Cross-school/class access is denied, including job status and private file access.
- [ ] PostgreSQL is the live store; R2 holds durable files; no production request depends on local SQLite or durable local disk files.
- [ ] Ingestion and bulk grading survive interruption and retries without duplicate publication.
- [ ] Database migrations run from an empty database, and the retained-data import has the expected record relationships and content.
- [ ] Existing table columns, defaults, nullability, constraints, and values match the SQLite baseline except the documented engine translations; new capabilities use additive tables.
- [ ] A database backup can be restored to a separate database, and retained R2 objects still match their restored references.
- [ ] Local setup and deployment instructions reflect the new system.

Use focused checks and adapt existing end-to-end coverage for these behaviors. Do not hold the migration for exhaustive new test infrastructure or unrelated cleanup.

## 6. Working schedule

| Window | Engineer A | Engineer B |
| --- | --- | --- |
| Weeks 1–2 | Frontend foundation and first complete workflow | PostgreSQL foundation, core records, retrieval, and start R2 |
| Weeks 3–4 | Remaining working screens and file/job integration | Finish R2, durable jobs, and remaining API migration; help frontend |
| Weeks 5–6 | Homepage SSR, deployment, targeted fixes | Cutover, recovery check, integration fixes |

Aim for a working integrated system by week 4 and release by week 6. Do not wait until the final week to connect the frontend to the new backend.

## 7. Change log and handoff notes

Keep changes to shared interfaces here or in the corresponding implementation PR. A short entry is enough; this is not an approval committee.

| Date | Interface or scope change | Owner | Frontend/backend impact |
| --- | --- | --- | --- |
| 2026-09-21 | Initial migration contract; file/job interfaces are proposed pending implementation | Both | Preserve working API behavior; coordinate asynchronous/file additions |

First next action: Engineer A starts the `web/` scaffold while Engineer B starts PostgreSQL schema and the first teacher/student workflow. No other architecture rewrite is needed to begin.
