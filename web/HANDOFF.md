# ArcadIA web-v2 handoff

> **History note (Oct 25, 2026):** this is Sean's handoff from `feat/web-v2`. That app has since replaced the earlier `web/`, so paths written as `web-v2/` are now `web/`, and the separate `web-v2` CI job and wrangler file are gone. See [README.md](README.md) for the current setup.

Updated October 19, 2026. Working branch: `feat/web-v2`. This document distinguishes implemented frontend work from proposed backend contracts and future requirements. It is a durable project document; temporary migration references remain in ignored `temp/`.

## Project intent and working rules

Replace the frontend using the supplied [ArcadIA Figma board](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=313-2), specifically its **Arcadia design systems** page. Work in `web-v2/`, preserve existing URLs and the existing applications. Production is still intended to use `expo/`; this frontend is a preview until explicitly promoted.

- Do only the requested work. Do not commit, push, deploy, or change external settings without authorization.
- The user runs the UI in their own browser. Avoid unnecessary browsing, downloads, and browser automation. A previous browser-check request was declined; no visual verification is claimed for this pass.
- Branch was requested off staging as `feat/new-webpage`, subsequently renamed `feat/web-v2`. Initial request included fetching origin main/staging; this document does not certify remote freshness.
- Keep secrets out of `global.ts`, tokens, frontend bundles, and committed files. `PUBLIC_*` values are public build configuration.
- Preserve routes when switching English/Español. Language preference uses `arcadia.lang`. All product flows should support both languages. Latest instruction: the language switch belongs **exclusively in user settings**.
- Put non-final reference files, scripts, screenshots, specimens, and unused migration code under Git-ignored `web-v2/temp/`. Production builds must exclude them.
- Reuse the design system and organized static assets; do not invent claims of pixel-perfect Figma parity where no final screen exists.

## Steps 1–8 and current status

The original numbered assistant response is not available in the retained conversation. The following numbering reconstructs the eight-stage sequence preserved under “Suggested sequence” in `temp/docs/ROUTE_MAP.md`: “Choose exact frames → visual tokens and common components → public/auth pages → role navigation → student dashboard/catalog/reader → teacher/admin dashboards → remaining explicitly scoped pages → browser review and relevant existing checks.” Work later advanced to teacher workflows at the user's direction.

| Step | Scope | Status |
| --- | --- | --- |
| 1 | Inventory existing pages/routes; select and map Figma frames | Initial inventory and mapping recorded; existing URLs preserved. Update as new workflows are implemented. |
| 2 | Visual foundations: tokens, public constants, shared components, static assets | Implemented; exact ALT Riviera font and image optimization remain pending. |
| 3 | Public pages and authentication | Landing, level/pricing/contact/legal drafts, login, registration and account settings implemented. OAuth and live contact verification remain pending. |
| 4 | Role navigation and authenticated layouts | Teacher workspace and guards implemented; student/admin workflows remain placeholders. Logo behavior still needs consistency across authenticated layouts. |
| 5 | Student dashboard, catalog and reader | Pending migration. Include the newly required chatbot. |
| 6 | Teacher and administrator dashboards | Teacher home and teacher frontend route pass implemented; advanced backend integrations and administrator migration remain pending. |
| 7 | Remaining explicitly scoped workflows | Partial; use the follow-up requirements below as the outstanding scope. |
| 8 | Browser, responsive/accessibility, live integration and release checks | Automated checks pass for this pass. User browser review, live backend testing and release approval remain pending. |

## Work accomplished during this conversation

### Foundations and public experience

- Created the separate `web-v2/` application, `tokens.css`, `global.ts`, shared primitives and organized visual assets.
- Created temporary design galleries/reference storage under `temp/`, excluded from production.
- Implemented the prospective-user homepage `/`, level pages `/secundaria` and `/preparatoria`, pricing `/precios`, general contact `/contacto`, and school intake `/contacto?tipo=escuela`. Legal pages are drafts.
- Implemented `/ingresar`, invite-code `/registro`, session handling, role guards, same-role `next` redirects, and account settings/password change/logout at `/{role}/cuenta`. Registration role comes from the school-issued code.
- Added English/Español text, persisted preference and document-language updates. The existing public-header switch has not yet been removed to satisfy the latest settings-only instruction.
- Bundled Sora and Geist; Sora substitutes for the unavailable ALT Riviera display font. Original image exports remain large and need release optimization.
- School intake uses proposed `/api/public/contact`; frontend implementation does not establish that contact delivery exists on the backend. No school/account provisioning is implied.

### Teacher dashboard and rubric draft

- Replaced `/docente` placeholder with class summaries, weekly activity/progress, upcoming assignments based on due dates, navigation, account menu and logout.
- Added `/docente/calificar` as a local PDF rubric draft: drop/pick, replace/remove, PDF/nonempty/20 MB checks. File stays in memory; there is no ingestion or server upload. Reload discards it.
- Kept the design-system styling and bilingual teacher labels. The latest request moves rubric grading into assignments and removes its standalone dashboard bubble; that follow-up is not implemented yet.

### Current teacher workflow pass

`src/app/teacherRoutes.ts` registers 23 lazy-loaded routes inside a guarded teacher workspace. The `docente` placeholder list is now empty. Shared tables, dialogs, confirmation/toast feedback, rich text/math, charts and export helpers were migrated using the existing v2 primitives.

| Routes | Implemented behavior and limitations |
| --- | --- |
| `/docente/clases`, `/docente/clases/:id`, `/docente/clases/:id/sesion`, `/docente/alumnos/:id` | Class list/detail, live session and student detail connected to existing API contracts. |
| `/docente/tareas`, `/docente/tareas/nueva`, `/docente/tareas/:id` | Assignment listing/creation and existing submission review, manual grading and release workflows. Review uses the existing live API implementation, not the proposed replacement review contract. Empty description-only assignments plus student upload are still follow-up scope. |
| `/docente/quizzes`, `/docente/quizzes/nuevo`, `/docente/quizzes/:id` | Generate, edit and explicitly confirm publication; results use existing quiz history. Correct answers are full option text. Results are read-only; no invented review/release endpoint. |
| `/docente/notas` | Explicit save by class/date, existing notes list, attachment upload/download/delete using current backend contracts. Attachments limited to 10 MB and supported document/image/text types. |
| `/docente/conceptos`, `/docente/monitor`, `/docente/tendencias`, `/docente/limites`, `/docente/exportar` | Migrated existing teacher views and printable assignment export. Live integration and exported-language parity still need review. |
| `/docente/materiales`, `/docente/presentaciones`, `/docente/presentaciones/:id`, `/docente/lecciones`, `/docente/lecciones/:id`, `/docente/preguntas`, `/docente/tareas/:id/lote` | Frontend screens exist, but depend on proposed backend services. Missing-service responses show an explicit unavailable message. They are not end-to-end completed features. |

Quiz generation/publication now use `/api/teacher/quiz` and `/api/teacher/quizzes/publish`; review uses `/api/teacher/quiz-history`. Notes use current class-notes/file endpoints rather than proposed file services. No backend changes were made in this pass.

The backend has a separate `/api/teacher/bulk-grade/sessions` workflow; it is not interchangeable with the per-assignment batch screen's proposed contracts. Integrate deliberately rather than assuming batch grading works.

Unused copied admin/student/proposed-review components were moved into `temp/reference/teacher-migration/`. They are references, not implemented routes.

### CI, dependencies and deployment support

- Updated CI to include `feat/web-v2` pushes and a v2 install/typecheck/test/build job in the required gate. Live GitHub CI execution is not certified by local checks.
- Reviewed dependency vulnerabilities and updated affected packages earlier in the conversation. This teacher pass adds KaTeX, DOCX and PPTX export support. A scoped `pptxgenjs` override pins `image-size` to `2.0.4`; the installation audit reported zero vulnerabilities at the time of checking. This is not a permanent safety guarantee.
- Added a real PPTX Blob-generation test and a browser build exclusion for Node-only `fs`/`https` imports in the export dependency.
- Created `web-v2/wrangler.jsonc` with `name: arcadia-demo`, `previews: {}`, `./dist` static assets and SPA fallback. Earlier preview configuration work also involved `web/wrangler.jsonc`.
- Diagnosed missing preview configuration, Worker-name mismatch, wrong build root, public build-variable scope, local JWT configuration, and exact-origin CORS errors. User corrected the trailing slash in the allowed preview origin.
- Explained staging, commit-message choices and end-to-end tests during development. No commit, push or deployment is part of this pass.

## New requirements to implement next

These are explicitly requested and **not claimed complete by this handoff**:

1. **Empty assignments and uploads:** Implemented for description-only file assignments. Students can submit one validated PDF, DOCX, TXT, PNG, or JPG up to 10 MB; teacher/student ownership checks, duplicate prevention, manual review, download, release, and deletion cleanup are covered by the new backend contracts and tests.
2. **Authenticated logo destination:** Implemented. SiteLayout now sends authenticated users to their role dashboard, and the teacher/student workspaces use the same role-aware destination.
3. **Settings-only language control:** Implemented. The public header no longer exposes a language switch; account settings retain the persisted English/Español control.
4. **Rubric workflow location:** Implemented. The standalone dashboard rubric action is removed; the local-only PDF rubric draft is embedded in assignment review. PDF ingestion remains intentionally local-only.
5. **Student chatbot:** Implemented on the student dashboard using the existing authorized `explica` agent and backend daily-limit controls.
6. **OAuth:** Google OAuth start/callback/session linking is implemented. It links existing school-managed accounts only for verified Gmail identities or matching Google Workspace hosted domains; other school-domain addresses must use the existing account password instead of automatic linking. Unknown accounts are rejected. Configure the server-only `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and `GOOGLE_FRONTEND_ORIGIN` variables before enabling it.
7. **Custom assignment amount:** Implemented as an explicit accessible numeric question-count field (1–40) for generated assignments, passed through to grounded generation and retained alongside prompt-based count parsing.

## Design references and remaining fidelity work

Useful nodes from the initial mapping: colors `313:350`, typography `313:462`, components `313:808`, homepage `356:456`, login `357:1026`, registration `357:1070`, school intake `370:1075`, teacher dashboard `358:1285`, teacher resources panel `360:567`, student dashboard `398:1764`/`357:745`, administrator dashboard `358:1329`.

Most teacher subpages have no separately mapped final Figma screen. They combine existing application workflows with v2 primitives; do not describe them as exact Figma reproductions. Initial design mapping is in ignored `temp/docs/ROUTE_MAP.md` when available locally. Durable asset documentation is in `src/assets/README.md`.

Remaining release work includes image optimization, supplied display font if licensed/available, translated export-content review, responsive and keyboard/screen-reader review, and live checks of loading/error/empty states and permissions.

## Running and configuring

### Frontend

From `web-v2/`, use Node 22.12+:

```sh
npm ci
npm run dev
```

Default local URL is `http://localhost:3002`; use the actual dev-server output if the port changes. Public API URL is configured with uppercase `PUBLIC_API_URL` at build time. Never substitute a private JWT secret. Confirm preview build-variable scope and rebuild after changes.

### Backend

From `backend/`, `bun run dev` starts the backend when its required environment is configured. A temporary local launch can use:

```sh
ALLOWED_ORIGINS="http://localhost:3002,http://127.0.0.1:3003" JWT_SECRET="$(openssl rand -hex 32)" bun run dev
```

API defaults to `http://localhost:3001`. Use an existing private local signing secret when available; generating a new one invalidates previous sessions. The backend requires a private signing secret of at least 32 bytes unless its explicit development fallback applies. Database setup is separate; follow backend documentation.

CORS origins must match scheme, hostname and port exactly, with **no trailing slash**. Staging needs `https://feat-web-v2.demo.arcadialearning.org` allowed. `localhost` and `127.0.0.1` are different origins.

Test fixtures previously discussed: `admin@test.com`, `teacher0@test.com` through `teacher2@test.com`, and `student0@test.com` through `student4@test.com`, with fixture password `Test1234!`. These only exist in a database populated by the test seed. They are not production accounts. **Do not run `seed:test` against an existing database: it wipes data.**

### Preview versus production

Current intended preview: [demo frontend](https://feat-web-v2.demo.arcadialearning.org), using staging backend `https://arcadia-backend-staging.onrender.com`.

For the v2 Workers preview configuration discussed here:

- Root directory: `/web-v2`.
- Build command: `npm ci && npm run build`.
- Preview deploy command: `npx wrangler preview`.
- Wrangler config: `web-v2/wrangler.jsonc`; connected Worker name must match `arcadia-demo`.
- Build variables belong to this project's build environment. Current npx command may install Wrangler during Cloudflare builds because it is not a v2 dependency.

Production should continue tracking `main` and the Expo application per the user's instruction. Expo Pages uses its own root/build settings (`expo`, `npm run build:web`, `dist`, `EXPO_PUBLIC_API_URL`). Do not apply v2 Worker settings to the production Pages project. Earlier discussion of conditional Pages branch builds was an option, not confirmation that such a setup was deployed. Recheck dashboard settings before any future deployment change.

## Verification and handoff boundary

This pass passed `npm run typecheck`, all **38 tests across 6 files**, and `npm run build`. Tests include the 23 teacher route registrations, role guarding, class links/counts, unavailable-service behavior, quiz generation/publication contracts, notes save contract, and actual PPTX output. Integration tests mock HTTP responses: they do not prove live backend availability.

No live browser visual verification or live-backend end-to-end testing was completed in this pass. No production readiness or deployment success is implied. Student/admin placeholder routes and proposed teacher services remain outstanding.

Changes are left uncommitted on `feat/web-v2` for review. Start the next session with `git status`, this document, `src/app/teacherRoutes.ts`, and `src/api/proposed.ts`. Do not discard unrelated work. Finish the new requirements above and missing integrations before calling the whole migration complete.
