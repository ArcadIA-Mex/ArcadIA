# API proposals for the web app

These are the full experience contracts, including later batches. The first live MVP
uses the existing class and assignment APIs with a smaller workflow; see
[`MVP_BATCH_1.md`](../MVP_BATCH_1.md). Its implementation does not imply these richer
contracts are complete.

Every endpoint the web app calls that the backend does not have yet. The screens are built
against these shapes and served by MSW mocks (`src/mocks`) until the backend lands them.
The TypeScript source of truth is [`src/api/proposed.ts`](src/api/proposed.ts); the mock
behaviour, which encodes the business rules below, is in `src/mocks/handlers/`.

**How to use this file:** agree the final shape of each endpoint with the frontend, record it
in `docs/MIGRATION_CONTRACT.md` §7, then delete the proposal here. If the backend changes a
shape, update `proposed.ts` and the mock in the same PR so the screens keep working.

Conventions for every endpoint below:

- All paths are under `PUBLIC_API_URL`. Auth is `Authorization: Bearer <token>`; the school
  comes from the token, never from the request body.
- Errors are `{ "error": "<Spanish message for the user>", "code"?: "<machine code>" }`. The
  web app shows `error` as is, so it must be safe and understandable for the role.
- Timestamps are Unix seconds. IDs are opaque strings.
- Request ids: the web app makes one per request and shows its first 8 characters as the
  support code on errors. It does not send it as an `X-Request-Id` header yet, because the
  backend CORS (`backend/src/index.ts`) only allows `Content-Type` and `Authorization` and
  browsers block any request with another custom header. To turn it on, add `X-Request-Id`
  to `allowHeaders` and `exposeHeaders`, log it, and return it on 5xx; then the web app
  sends it again.
- `202 Accepted` responses return `{ jobId, status }` and are followed with `GET /api/jobs/:jobId`.

---

## Needed for pilot (core)

### Feature flags and interest

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/school/features` | — | `Record<FeatureKey, 'on' \| 'soon' \| 'off'>` |
| POST | `/api/feature-interest` | `{ feature: FeatureKey }` | `{ ok: true }` |

`FeatureKey` = `materials | lessons | topics | trends | learning_insights | agent_evalua`.

- Scoped to the caller's school by the token; any role can read it.
- Keys the backend does not return fall back to the pilot defaults in the web app
  (`DEFAULT_FEATURES`: all six `soon`). If the call fails, the web app uses the defaults.
- Anything without a key is core and always on.
- `trends` must stay `soon` until H2 is fixed (see LAUNCH_CHECKLIST.md).
- Interest is idempotent per user and feature (a second POST is a no-op). Store user, school,
  feature and time so the team can see demand per school. No other data.
- Screens: every page (nav in `AppShell`, route guard `FeatureGate`), the Evalúa card on
  `/estudiante/agentes`, the "Me interesa" button on each Próximamente page.

### Roster import (#54)

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/admin/users/import` | `{ rows: Array<RosterRow & { row: number }>, dry_run: boolean }` | `RosterImportResult` |

```ts
interface RosterRow {
  nombre: string; apellido: string; email: string;
  rol: 'estudiante' | 'docente';
  grado: number | null;   // stored grade code: 6–8 secundaria, 10–12 preparatoria; null for teachers
  grupo: string | null;   // 1–3 uppercase letters/digits; null for teachers
}
interface RosterImportResult {
  dry_run: boolean;
  valid: number;          // rows that would be / were created
  created: number;        // 0 on a dry run
  errors: Array<{ row: number; field: keyof RosterRow | null; message: string }>;
  accounts: Array<{ row: number; email: string; activation_code: string }>; // commit only
}
```

- Admin only, into the admin's school. `row` is the 1-based line in the admin's file (header
  is line 1) and must be echoed back in `errors` and `accounts`.
- The browser already validated the rows (required fields, email format, role, grade, group,
  duplicate emails in the file) and sends only valid rows. **The server must re-validate
  everything**; the request could be hand-made.
- Server-only checks: email already has an account in any school → `{ field: 'email',
  message: 'Ya existe una cuenta con este correo' }`; duplicates within the request.
- Dry run creates nothing. Commit creates only the rows without errors, in one transaction.
- Maximum 500 rows per request.
- Accounts are created without a password. Each gets a single-use, crypto-random
  activation code (not `Math.random`, see audit "Low" list) that the person redeems on
  `/registro` to set a password. The admin downloads the codes once; they are not shown again.
- Students are created with consent status `pending`.
- Screen: "Importar CSV" dialog on `/admin/usuarios`. The dialog's CSV downloads neutralize
  cells starting with `= + - @` (audit M7).

### Privacy notice acknowledgement

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/me/privacy-ack` | — | `{ version: string \| null, acknowledged_at: number \| null }` |
| POST | `/api/me/privacy-ack` | `{ version: string }` | `{ version, acknowledged_at }` |

- Any signed-in user; the web app only asks students today.
- The web app shows the one-time summary while `version` differs from its
  `PRIVACY_NOTICE_VERSION` (`src/features/privacy/version.ts`, now `2026-09-borrador`), so
  bumping the constant asks everyone again.
- Keep every acknowledgement (user, version, time), not just the latest: it is evidence.
- Screen: `PrivacyNotice` dialog in the student shell.

### Parental consent

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/admin/users` (existing) | — | student rows gain `consent_status`, `consent_guardian_name`, `consent_updated_at` |
| POST | `/api/admin/users/:id/consent` | `{ status: 'granted' \| 'revoked', guardian_name?: string }` | `{ consent_status, consent_guardian_name, consent_updated_at }` |

- `consent_status` is `pending | granted | revoked`; new students start `pending`.
- Admin only, student in the admin's school. `guardian_name` is required for `granted`.
- The school keeps the signed paper form; ArcadIA stores only status, guardian name, who
  recorded it and when. Keep the history.
- **Consent does not block AI use today.** Whether it should is an open product decision.
- Screens: consent column and actions on `/admin/usuarios` (Estudiantes tab); printable
  template at `/admin/consentimiento`.

### Existing endpoint used in a new way: admin password reset

`PATCH /api/admin/users/:id` with `{ password }` (already in `endpoints.ts`). The web app
enforces 8+ characters; the backend must too, and should revoke the user's existing
sessions (audit M1). Screen: "Restablecer contraseña" on each row of `/admin/usuarios`.

### Uploads (R2) and background jobs — MIGRATION_CONTRACT §3

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/files/uploads` | `{ filename, mime_type, size_bytes, purpose }` | `{ fileId, uploadUrl, headers, expiresAt }` |
| PUT | `uploadUrl` (presigned R2) | file bytes with `headers` | — |
| POST | `/api/files/:fileId/complete` | `{}` | `FileRecord` |
| GET | `/api/files/:fileId/download` | — | `{ url, expiresAt }` |
| GET | `/api/jobs/:jobId` | — | `Job` (`status`, `progress_current/total`, `result`, `error_message`, `attempts`) |
| POST | `/api/jobs/:jobId/retry` | `{}` | `{ jobId, status }` |

- `purpose` is `rubric | submission | bulk_grading | teacher_material | textbook | class_note | roster`.
- Size limits the mocks enforce: 10 MB rubric/submission/bulk_grading/class_note, 25 MB
  teacher_material, 200 MB textbook, 2 MB roster.
- `complete` fails with 400 if the object is not in R2 yet. Files are private; downloads are
  short-lived signed URLs, only for users allowed to see the owning record.
- Retry only for `failed` jobs. The web app polls a job while it is `queued`/`running`, starting at 1 s and backing off to 5 s.
- Screens: every upload (`useUpload`/`FileDrop`), `JobStatus`, batch grading, rubric upload,
  student file submission, class-note attachments, textbook requests.

### Grade review with AI draft cap and bonus (US-03)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/teacher/assignments/:id/review` | — | `AssignmentReview` |
| POST | `/api/teacher/submissions/:id/approve` | `{ score, bonus_points, feedback, criteria? }` | `SubmissionReview` |
| POST | `/api/teacher/submissions/:id/release` | `{}` | `SubmissionReview` |
| POST | `/api/teacher/assignments/:id/approve-drafts` | `{}` | `{ approved: number }` |
| POST | `/api/teacher/assignments/:id/release-approved` | `{}` | `{ released: number }` |
| GET | `/api/teacher/submissions/:id/history` | — | `GradeAuditEntry[]` |

- Review status per submission: `ungraded → draft (AI) → approved (teacher) → released`.
  **Students only ever see `released`.** No AI grade on free text or uploads is released
  without a teacher action (audit H5).
- `ai_draft_cap` (0.8 in the mocks, pending product confirmation): the AI draft can award at
  most 80% of `max_score`; the teacher can add a bonus of up to the remaining 20%.
  `score + bonus_points ≤ max_score`, `0 ≤ bonus_points ≤ max_score × (1 − cap)`.
- Release requires `approved`. `release-approved` publishes all approved ones.
- History keeps the original AI score and every edit/approve/release with actor and time.
- Student result extras on `GET /api/student/assignments/:id` (existing):
  `bonus_points`, `criteria`, `teacher_note`, only once released.
- Screens: `/docente/tareas/:id` (review table and panel), `/estudiante/trabajo/tarea/:id`.

### Rubrics (US-02)

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/teacher/rubrics/parse` | `{ fileId }` or `{ text }` | `{ criteria: RubricCriterion[] }` |
| PUT | `/api/teacher/assignments/:id/rubric` | `{ criteria, source_filename }` | `Rubric` |
| DELETE | `/api/teacher/assignments/:id/rubric` | — | — |

- Criteria must add up to the assignment's `max_score` (400 otherwise). AI drafts then score
  per criterion (`criteria` on the review).
- Screen: rubric card on `/docente/tareas/:id`. It sits on a core screen; if the backend
  cannot ship it for the pilot, it can be put behind a flag.

### Batch grading (US-01)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/teacher/assignments/:id/batch` | — | `BatchSession` |
| POST | `/api/teacher/assignments/:id/batch` | `{ file_ids }` | `202 { jobId, status }` |
| PATCH | `/api/teacher/batch-documents/:id` | `{ student_id }` | `BatchDocument` |
| POST | `/api/teacher/batch-documents/:id/retry` | `{}` | `202 { jobId, status }` |
| DELETE | `/api/teacher/batch-documents/:id` | — | — |
| POST | `/api/student/assignments/:id/upload` | `{ file_id }` | `202 { jobId, status }` |

- Up to 40 files per request. Files are matched to students by filename; unmatched ones are
  assigned by hand. Graded files become review **drafts** (never released automatically).
- `low_confidence` flags hard-to-read handwriting; `plagiarism` is `null` until a detection
  approach is approved (shown to teachers only, worded as "posible coincidencia").
- A student can upload once per assignment (400 if already submitted).
- Screens: `/docente/tareas/:id/lote`, file hand-in on `/estudiante/trabajo/tarea/:id`.

### Quiz generation extras and timed attempts (US-05)

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/teacher/quizzes/generate` | `{ classId, tocItemId?, topic, count, open_ratio, language }` | `{ questions: MixedQuizQuestion[], topic }` |
| POST | `/api/teacher/quizzes/regenerate-question` | generate input + `{ index, type, exclude }` | `MixedQuizQuestion` |
| POST | `/api/teacher/quizzes/publish-v2` | `{ classId, topic, questions, time_limit_minutes }` | `{ id, quiz_number }` |
| POST | `/api/student/quizzes/:id/start` | `{}` | `{ started_at, deadline_at, server_now }` |

- `count` 5–30; `open_ratio` 0–1 in 0.1 steps and the result must contain exactly
  `round(count × open_ratio)` open questions; `time_limit_minutes` null or 5–120.
- Every question carries `fuentes` (book, page, section). Generation is scoped to the chosen
  unit and discipline (audit H7).
- Timed attempts follow the **server** deadline: `start` is idempotent and returns the
  existing session. Submissions after `deadline_at + 30 s` get `409 { code: 'quiz_expired' }`.
  The web app auto-submits at the deadline using `server_now` to correct device clocks.
- Student quiz detail (existing `GET /api/student/quizzes/:id`) gains `time_limit_minutes`,
  `question_types`, `session`, `open_pending` (open answers wait for teacher review) and
  `open_results` (`[{ question_index, score, feedback }]`, only once released).
- Screens: `/docente/quizzes/nuevo`, `/estudiante/trabajo/quiz/:id`.

### Quiz review (US-05)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/teacher/quizzes/:id/review` | — | `QuizReview` |
| POST | `/api/teacher/quiz-attempts/:id/approve` | `{ open: [{ question_index, score, feedback }] }` | `QuizAttemptReview` |
| POST | `/api/teacher/quiz-attempts/:id/release` | `{}` | `QuizAttemptReview` |
| POST | `/api/teacher/quizzes/:id/approve-drafts` | `{}` | `{ approved: number }` |
| POST | `/api/teacher/quizzes/:id/release-approved` | `{}` | `{ released: number }` |

- Every question is worth 1 point. Multiple-choice answers are scored on submit; each open
  answer gets an Evalúa draft (`ai_score` 0, 0.5 or 1 and `ai_feedback`).
- Status per attempt follows US-03: an attempt with only multiple-choice questions is
  `released` on submit; any open answer makes it a `draft` until the teacher approves and
  releases it (audit H5). Students never see draft or approved open grades.
- `approve` needs a score of 0, 0.5 or 1 for every open answer (400 otherwise) and is
  rejected once released. `approve-drafts` copies the AI grades as they are.
- `auto_submitted` is true when the server receives the answers at or after `deadline_at`.
- `GET /api/teacher/quiz-history` quiz rows gain `pending_review` (attempts not released).
- "Permitir otro intento" uses the existing `DELETE /api/teacher/quiz-attempts/:id`.
- Screen: `/docente/quizzes/:id` (results per question, attempts table and review panel).

### Agent citations and hint mode (US-10)

Extra fields on the existing `POST /api/student/agent` response:

- `modo`: `respuesta | pista | sin_fuente`. `pista` when the question matches an open
  assignment (hints, not the answer); `sin_fuente` when no book passage supports the answer.
- `fuentes_detalle`: `Array<{ libro, materia, pagina, seccion }>`.
- Screen: agent chat (`/estudiante/agentes/:agent`), which shows citation chips, or a notice
  that the answer does not cite the book. Public copy no longer promises a citation on every
  answer.

### AI settings and usage (US-08)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/admin/ai-settings` | — | `AiSettings` |
| PUT | `/api/admin/ai-settings` | `{ daily_cap, busca_daily_cap, class_overrides }` | `AiSettings` |
| GET | `/api/admin/ai-usage` | — | `AiUsageRow[]` |

- Caps are integers 1–200. The daily counter resets at 00:00 America/Mexico_City.
- A student over the cap gets `429 { code: 'daily_limit' }` from the agent endpoint.
- Teachers may **lower** a group's limit (`PUT /api/teacher/limits`, existing) but never above
  the school cap (400).
- Screens: `/admin/limites`, `/docente/limites`, student home usage meter.

### Managed classes (US-09)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/admin/managed-classes` | — | `ManagedClass[]` |
| POST | `/api/admin/managed-classes` | `ClassInput` | `ManagedClass` |
| PATCH | `/api/admin/managed-classes/:id` | `Partial<ClassInput>` | `ManagedClass` |
| PUT | `/api/admin/managed-classes/:id/schedule` | `{ day_of_week, start_time, end_time }` or `{ clear: true }` | `ManagedClass` |
| DELETE | `/api/admin/managed-classes/:id` | — | `{ archived: boolean }` |
| GET | `/api/admin/managed-classes/:id/students` | — | `EnrolledStudent[]` |
| POST | `/api/admin/managed-classes/:id/students` | `{ student_ids }` | `{ enrolled }` |
| DELETE | `/api/admin/managed-classes/:id/students/:studentId` | — | — |
| GET | `/api/admin/students/search?q=` | — | `EnrolledStudent[]` (min 2 characters) |

- **Only admins create classes** (audit H1); the web app has no teacher class creation.
- At least one teacher per class; grade/group/subject unique per school; end time after
  start time. Delete archives instead when graded work exists.
- `textbook_id` null means the SEP book for the subject.
- Screens: `/admin/clases`, `/admin/clases/:id`.

### Textbook requests (US-12)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/admin/textbook-requests` | — | `TextbookRequest[]` |
| POST | `/api/admin/textbook-requests` | `{ title, edition?, isbn?, grade?, subject?, file_id? }` | `TextbookRequest` |
| GET | `/api/staff/textbook-requests` | — | `TextbookRequest[]` (all schools) |
| POST | `/api/staff/textbook-requests/:id/approve` | `{}` | `TextbookRequest & { jobId, status }` |
| POST | `/api/staff/textbook-requests/:id/reject` | `{ reason }` | `TextbookRequest` |

- Status: `requested → approved → ingesting → ready`, or `rejected` with a reason.
- Staff endpoints require ArcadIA platform staff: the web app reads a proposed
  `isPlatformStaff` flag on the user from `/auth/me`.
- A school's own textbook is **private to that school**: its chunks must never be retrieved
  for another school (see LAUNCH_CHECKLIST.md). ISBN is validated as ISBN-10/13.
- Screens: `/admin/libros`, `/admin/libros/revision`, textbook select in the class form.

### Class-note attachments

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/teacher/class-notes/:classId/attachments` | `{ note_date, file_id }` | `{ id, filename, mime_type, file_size, file_id }` |

Replaces base64 attachments in SQLite (audit "Low" list). Screen: `/docente/notas`.

### Public contact form

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/public/contact` | `{ name, email, school, role, message }` | `{ ok: true }` |

Unauthenticated: needs rate limiting and spam protection. Until it exists, `/contacto` shows
a prefilled `mailto:` link to `PUBLIC_CONTACT_EMAIL` when the POST fails.

---

## Próximamente (behind flags, not needed for the pilot)

These screens exist and are tested, but pilot schools see a Próximamente page and the
screens never call these endpoints while the flag is `soon` or `off`.

### Teacher materials — flag `materials` (US-04)

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/teacher/materials?q=` | — | `TeacherMaterial[]` (with `snippet` when searching) |
| GET | `/api/teacher/materials/quota` | — | `{ used_bytes, limit_bytes }` |
| POST | `/api/teacher/materials` | `{ file_id, title, unit_id, class_ids }` | `{ material } & { jobId, status }` |
| DELETE | `/api/teacher/materials/:id` | — | — |

500 MB per teacher (413 `{ code: 'quota' }`); a unit and at least one class are required;
ingestion is a job. Screen: `/docente/materiales`.

### Lesson plans — flag `lessons` (US-11)

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/teacher/lessons` | `{ classId, unitId, minutes, source }` | `LessonPlan` |
| GET | `/api/teacher/lessons` | — | `LessonPlan[]` |
| GET | `/api/teacher/lessons/:id` | — | `LessonPlan` |
| PUT | `/api/teacher/lessons/:id` | `LessonPlan` | `LessonPlan` |
| POST | `/api/teacher/lessons/:id/regenerate` | `{ section, line }` or `{ part, line }` | `{ text }` |
| POST | `/api/teacher/lessons/:id/regenerate-block` | `{ part: 'sections' \| 'reading', index }` | `LessonBlock` (+ `minutes` for a section) |

30–120 minutes; `source` is `textbook | materials`. TCH-08 adds `reading`: a short text for
students in blocks, next to the plan (`sections`) and the teacher script. A regenerated block
replaces one section or reading block and keeps the rest.
Screens: `/docente/lecciones`, `/docente/lecciones/:id` (DOCX and PPTX export are client-side).

### Slide decks — flag `slides` (TCH-07)

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/teacher/decks` | `{ classId, unitId, materialId \| null, slideCount }` | `SlideDeck` |
| GET | `/api/teacher/decks` | — | `SlideDeck[]` (the teacher's own classes) |
| GET | `/api/teacher/decks/:id` | — | `SlideDeck` |
| PUT | `/api/teacher/decks/:id` | `{ title, slides }` | `SlideDeck` |
| POST | `/api/teacher/decks/:id/slides/:index/regenerate` | `{}` | `Slide` |
| DELETE | `/api/teacher/decks/:id` | — | — |

- Generated from one of the teacher's ready materials (`materialId`) or, when null, the
  class textbook, scoped to the chosen unit. 5–15 slides; generation under 60 seconds
  (make it a job if it can take longer). A material still processing is a 400.
- Each slide has a title, bullets, speaker notes and `sources`; for a material the source is
  the file title and the page or slide number it came from.
- Screens: `/docente/presentaciones`, `/docente/presentaciones/:id` (PPTX export is client-side).

### Grounding rule for every generator (TCH-09)

Every generated block (slide, lesson section, reading block, quiz question) carries
`sources`. **A block the model cannot ground must come back with `sources: []`, never with an
invented citation.** The web app treats an empty list as ungrounded: it hides the block behind
a warning, offers to regenerate it, and leaves it out of every export. Regenerating must return
a grounded block or an error.

### What students ask — flag `topics` (US-06)

`GET /api/teacher/topics?classId=&days=7|30` → `{ refreshed_at, units: UnitTopics[] }`.
Only the teacher's own classes; examples are anonymized (no names); units with fewer than
10 prompts return no topics. Screen: `/docente/preguntas`.

### Trends and pedagogy — flag `trends` (existing endpoints)

`GET /api/teacher/trends`, `GET /api/teacher/pedagogy`, `POST /api/teacher/pedagogy/refresh`
already exist. The flag stays `soon` until the analysis is limited to the teacher's own
classes (audit H2). Screen: `/docente/tendencias`.

### School learning insights — flag `learning_insights` (US-07)

`GET /api/admin/insights?grade=&subject=&from=&to=` → `SchoolInsights` (weekly volume, Bloom
levels, top units by grade and subject). Groups with fewer than 5 distinct students are
suppressed and counted in `suppressed_groups`. Screen: `/admin/aprendizaje`.

### Evalúa agent — flag `agent_evalua`

No endpoint or screen yet: only the Próximamente card on `/estudiante/agentes`.
