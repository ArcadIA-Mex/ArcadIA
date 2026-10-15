# Pilot launch checklist

The first MVP implementation and current release gates are in
[`MVP_BATCH_1.md`](../MVP_BATCH_1.md). Security fixes and the narrower assignment/class
workflow have been implemented locally; the checkboxes here are not proof of deployment.
Later full-experience API proposals are deferred, while privacy/consent, vendor, content
and recovery obligations remain launch prerequisites.

What has to be true before the web app goes to pilot schools, for everything **outside the
frontend**. IDs such as C1 and H2 refer to findings in [`PROJECT_AUDIT.md`](../PROJECT_AUDIT.md).
The endpoints the pilot screens need are in [`API_PROPOSALS.md`](API_PROPOSALS.md), section
"Needed for pilot (core)".

A pilot does not start until every item under **Backend** and **Legal** is checked.

## Backend (owner: Sean)

The code fixes below, plus the findings from the review of the PostgreSQL migration (#68),
are tracked with file references and tests in
[#70](https://github.com/ArcadIA-Mex/ArcadIA/issues/70).

- [ ] **C1 — Refuse to start without a strong JWT secret.** Outside development and test,
  startup fails when `JWT_SECRET` is missing, is the committed development value, or is
  shorter than 32 bytes. Rotate the production secret after the fix. Authentication reloads
  the user's current role, school and active flag instead of trusting the token (also M1).
- [ ] **H1 — Only admins create classes.** Remove or lock `POST /api/teacher/classes`; classes
  come from the managed-classes endpoints. Test: a teacher cannot claim another group's
  grade/group/subject and gain access to its students.
- [ ] **H2 — Trends and pedagogy analyse only the teacher's own classes.** Authorize the
  grade/group/subject before querying, enforce it in SQL, drop subjectless prompts without a
  class link, and purge caches built under the old scope. Prompts without a subject are
  excluded. Until then the `trends` flag stays `soon` for every school.
- [ ] **H5 — No auto-release for AI-graded free text or uploads.** Every AI grade on open
  answers or uploaded work stays a draft until a teacher approves and releases it
  (`review.approve` / `release` in API_PROPOSALS). Submissions are passed to the model as
  untrusted data, separate from the rubric, and score totals are checked in code.
- [ ] **H6 — Reproducible secundaria content, out of git.** The grade 6–8 and preparatoria
  book text is now committed (`backend/src/migrations/secundaria-content-2026-08.json.gz`,
  `backend/data/hs_chunks.json.gz`, about 33 MB). Move both to private storage with a
  SHA-256 checksum, verify it on load, untrack them, expose per-grade readiness, and fail
  closed when content is missing. Purging them from git history is a separate team decision.
- [ ] **C2 — Backups and a restore drill.** Persistent disk verified, encrypted off-site
  snapshots on a schedule, a written restore procedure with RPO/RTO, and one restore drill
  done and recorded before the first pilot school.
- [ ] **School-private textbook isolation.** A textbook a school uploads (US-12) is retrieved
  only for that school. The audit notes textbook chunks, the FTS index and the TOC are
  shared globally ("Authentication and tenancy"), so this needs a school scope on private
  books plus an automated test: **school A's book never answers a question from school B**.
- [ ] **H4 — AI vendor terms.** Signed or published terms from OpenRouter and each
  downstream model provider in use: no training on our data and no retention (or a stated
  short retention), subprocessor list, and region. Minimize payloads (no student names
  where not needed). The provider names go into the final privacy notice.
- [ ] **First-batch integration.** Verify the live workflows selected in MVP_BATCH_1.md;
  keep deferred controls gated. Durable privacy acknowledgement and the school's
  consent requirements remain required before launch.
- [ ] **H7 — Quiz retrieval scoped to unit and discipline** (listed in the audit as High; the
  quiz generator is core for the pilot).
- [ ] **Accent-insensitive search on PostgreSQL**, before production switches engines.
  SQLite's search ignores accents; Postgres' `spanish` config does not, so "ecuacion" stops
  finding "ecuación" and agents cite the book less.
- [ ] **Daily limits and "today" in Mexico City time.** Days are bucketed in the server's
  timezone (UTC on Render), so limits reset at 18:00 local time instead of midnight (US-08).
- [ ] **No crash on boot from one bad curriculum file.** The stricter index import is right for
  the CLI, but at startup it should log, keep the existing curriculum and retry next boot.
- [ ] **No API-wide stalls.** Registration hashes passwords inside a database transaction,
  and every student page load renumbers quizzes with write transactions; both block other
  requests under classroom load.

## Legal (owner: founders, with counsel)

- [ ] **Book licensing.** Written confirmation that ArcadIA may ingest, index and quote the SEP
  free textbooks, and a licence (or the school's written authorization) for every
  publisher book a school uploads.
- [ ] **Privacy notice.** Final Spanish text for `/privacidad` replacing the draft, covering the
  data used, that teachers see students' questions to the agents, the AI providers (H4),
  retention periods, minors, and how to exercise rights. Bump `PRIVACY_NOTICE_VERSION` in
  `web/src/features/privacy/version.ts` when it ships so every student acknowledges it.
- [ ] **Parental consent form.** Approve (or replace) the template at `/admin/consentimiento`,
  now marked "pendiente de revisión legal". Decide whether AI use must be blocked for
  students without recorded consent (today it is not).
- [ ] **School contract.** The school owns the data and is the controller; ArcadIA processes
  it on the school's behalf. Covers security, subprocessors, breach notice, and deletion or
  return of data at the end of the pilot.
- [ ] **H3 — No privacy controls that do not work.** Done in `web/` (no toggles); the Expo app
  must not ship to pilots.

## Operations (owner: founders)

- [ ] **Monitoring.** Backend exception tracking and alerting, structured logs with the
  `X-Request-Id` the web app sends, and a health check that covers the database, the search
  index and per-grade content ("Operational readiness"). The web app reports browser
  errors to `PUBLIC_ERROR_ENDPOINT`; set it for staging and production.
- [ ] **Support channel.** One address or number for pilot teachers and admins, with an owner
  and a response time we can actually meet. Set `PUBLIC_CONTACT_EMAIL` for the public
  contact form fallback.
- [ ] **Teacher training guide.** A short Spanish guide for pilot teachers: logging in,
  creating and grading an assignment (AI drafts are proposals to review), quizzes, the
  Monitor, and what students are told about privacy.
- [ ] **Admin onboarding.** Roster import template, consent form printing and tracking, and
  password resets explained for each pilot school's admin.

## Already handled in the web app

For reference, not blockers: role-prefixed routes that survive a refresh; per-school feature
flags with Próximamente pages; no `Alert.alert` (H8); loading, empty and error states on
every screen (M9); axe WCAG 2.1 AA checks and 375/1440 px checks in CI (M10, partly: the
English translation covers the public site and shared UI only); CSV exports neutralize
formula cells (M7, web exports only); public copy that only promises what the backend
guarantees; the student privacy summary and school-run consent tracking.
