# Roadmap

What we would build next, in priority order. Our focus is the **teacher side**.

Every item below was once a front-end prototype running against mock data, but the backend never supported it, so production showed "Próximamente" or hid it. We removed that code to keep the app lean. To start on one:

- **Endpoint contracts** (request and response shapes, user story numbers) are in [`API_PROPOSALS.md`](API_PROPOSALS.md).
- **The old prototype screens and mocks** can be recovered from staging commit `7446ca9`, the last commit that had them, for example `git show 7446ca9:web/src/features/decks/DecksPage.tsx`.

## Teacher

| Priority | Feature | What it does | Backend needed |
|---|---|---|---|
| 1 | **Batch grading** (US-01) | Upload a stack of scanned submissions, match them to students and grade them in one pass with AI drafts. | `/teacher/assignments/:id/batch` and `/teacher/batch-documents/*`, plus uploads (see below). An older `/teacher/bulk-grade` API with a different contract was removed; its `bulk_grading_*` tables are still in the schema and could be reused. |
| 2 | **Rubric review with AI draft caps** (US-02, US-03) | Criteria-based rubrics, per-criterion scores, an approve-then-release flow and an audit trail of grade changes. | `/teacher/assignments/:id/review`, `/teacher/submissions/:id/approve` and `/release`, and rubric storage per assignment. |
| 3 | **Lesson plan extras** (US-11, TCH-08) | Plans are generated and edited at `/docente/lecciones`. Still missing: regenerate one section, a short reading for students, Word export. | `POST /teacher/lessons/:id/regenerate-section`, grounded in the textbook (TCH-09). |
| 4 | **Slide decks** (TCH-07) | Generate a slide deck from a unit, edit slides, export to PowerPoint. | `/teacher/decks/*`, grounded in the textbook. |
| 5 | **Teacher materials** (US-04) | Upload a teacher's own PDFs and slides so the AI can use them alongside the textbook. | `/teacher/materials`, with a storage quota and uploads. |
| 6 | **Timed quizzes with open answers** (US-05) | Mixed multiple-choice and open questions, a timer, teacher review of open answers before release. | `/teacher/quizzes/generate`, `/student/quizzes/:id/start`, and `/teacher/quiz-attempts/*` approval and release. |

## School admin

| Priority | Feature | What it does | Backend needed |
|---|---|---|---|
| 7 | **Roster import** (#54) | Create many student and teacher accounts from a CSV, with a dry run that shows errors per row. | `POST /admin/users/import` |
| 8 | **Parental consent tracking** | Record that the signed consent form came back for each student, and revoke it. | `POST /admin/users/:id/consent`, plus consent fields on `/admin/users` |
| 9 | **School learning insights** (US-07) | Which topics and Bloom levels each grade struggles with, across the school. | `/admin/insights` |
| 10 | **Textbook requests** (US-12) | Ask for a new textbook to be added; platform staff approve and ingest it. | `/admin/textbook-requests`, `/staff/textbook-requests/*` |
| 11 | **AI settings and usage** (US-08) | Per-class daily caps and a usage report. Today admins set limits on `/admin/limites`. | `/admin/ai-settings`, `/admin/ai-usage` |

## Student

| Priority | Feature | What it does | Backend needed |
|---|---|---|---|
| 12 | **Evalúa agent** | A practice-test assistant next to Explica, ResumIA, Destaca and Busca. | A new agent in `backend/src/services/agents` |

## Platform

- **Uploads and background jobs.** Batch grading, materials and class-note attachments all need signed uploads (R2) and job status: `/files/uploads`, `/files/:id/complete` and `/jobs/:id`.
- **Privacy notice acknowledgements.** Students see the privacy summary once per browser session today. Recording it server side (`/me/privacy-ack`) would show it once per notice version instead.
- **Per-school feature flags.** If features ship one school at a time, add `/school/features` and bring back a small flag check in the router.

## Teacher usage tracking (#114)

Local implementation adds content-free teacher events and a school-admin-only dashboard at `/admin/uso-docente`. Brian approved school scoping and 30-day raw retention. See [implementation and deployment notes](TEACHER_FEATURE_USAGE.md). Maintainer review and deployment remain pending; textbook exercise producers are reserved until that feature exists.
