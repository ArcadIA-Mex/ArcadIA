# Teacher calendar and review queue

Ticket: #128. Route: `/docente/calendario`. Navigation: **Calendario**.

The weekly agenda reads the existing authenticated `/api/teacher/classes` and `/api/teacher/assignments` endpoints. It adds no database schema, migration, endpoint, upload or enrollment model. Existing MSW handlers serve the same requests.

## Behavior

- Weeks run Monday through Sunday. Date and class filters apply to the agenda. The class selector includes assessment cohorts with historical work as well as active scheduled classes.
- A class recurs on its stored `day_of_week`, with its existing start/end times. This does not add multiple weekly sessions to a class.
- Assignment due timestamps are grouped and displayed in `America/Mexico_City`. A browser in another timezone sees the same local calendar date. The date control selects the week containing the chosen date.
- The review queue spans **all dates**, including overdue and undated work. Its label explains this; the class filter applies to it. Counts represent submissions still pending review/release, not assignment counts.
- Classes link to class detail. Deadlines and review items link to the existing assignment review/release screen. Each source appears once per appropriate occurrence.
- Undated assignments and unscheduled classes are counted separately with links to their source lists. Current quizzes do not expose due dates and therefore do not receive invented deadlines.
- `Actualizar` refreshes both datasets. Normal query invalidation after teacher changes refreshes the calendar when returning from the grading flow. Window focus/re-entry also uses normal query refetch behavior.
- Query keys include school and account identity beneath the existing teacher/classes and teacher/assignments invalidation prefixes. Authorization remains on the backend; the client class filter is a presentation filter.
- Loading, retryable error, empty-week and empty-review states are distinct. Native date/select controls, week buttons and a focusable review jump target support keyboard use.

## Verification

- Unit coverage: Mexico City midnight, Monday/Sunday/year boundaries, week endpoints, source deduplication, subject/cohort filtering and overdue/undated review ordering.
- Page integration: links, class filtering, review invalidation, scoped query keys, retry recovery and student route denial before teacher API requests.
- Browser coverage: teacher navigation, date/class filters, source links, previous/next week keyboard behavior, review jump focus, axe and content bounds at 1440px and 375px.
- Real-backend classroom flow: publish a dated assignment, submit as a student, find its deadline and pending review from the calendar, release as teacher, then confirm it leaves the review queue and remains visible to the student.

Commands (from `web/`):

```sh
npm run typecheck
npm run lint
npm test
npm run e2e -- --workers=2
npm run e2e:mvp
PUBLIC_API_URL=http://127.0.0.1:3321 npm run build
```

The build URL is a local validation value. Local implementation and tests do not establish deployment readiness. The ticket stays open until review and delivery through the normal staging process.

## Local results, 2026-11-01

Typecheck and lint passed. The complete Vitest suite passed 161 tests across 20 files. The full mock browser suite passed 39 tests with two workers. The real-backend classroom journey passed. After final layout and jump-link refinement, both calendar viewport tests passed again, including axe and keyboard focus. Production build passed. No backend schema or production configuration changed.

Rendered screenshots: [desktop](screenshots/teacher-calendar-1440.png), [phone](screenshots/teacher-calendar-375.png). This is a new route, so no previous calendar screen exists for a before image.

## Final local review, 2026-11-02

The existing implementation passed source review without further code changes. Web typecheck, lint, all 161 unit tests and the production build passed again. The real-backend classroom journey passed, including finding a submitted assignment in the calendar and removing it from the review queue after grade release. Both calendar browser tests passed at 1440px and 375px with axe, keyboard navigation, source links and clipping checks. Backend typecheck and 261 tests passed; four PostgreSQL integration tests were skipped because no disposable PostgreSQL URL was supplied. This feature adds no database changes.

The complete mock browser suite also passed all 39 tests with two workers. Desktop and phone screenshots above were refreshed from this run.

Reviewer checks:

- Open **Calendario** as a teacher, change the week and class, and follow class and assignment links.
- Confirm the review queue includes overdue and undated work regardless of the selected week.
- Release a reviewed grade and return to the calendar; the released submission must leave the pending count.
- Check the layout at 375px and use the keyboard to navigate weeks and jump to **Por revisar**.

Implementation and local review are complete. Maintainer approval and delivery through staging remain required; the GitHub ticket remains open until that process completes.
