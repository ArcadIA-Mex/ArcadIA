# Existing routes → Figma design map

Inventory date: 2026-10-17. Re-audited against the current router and Figma page on 2026-10-17. Scope: the existing `web` application and the supplied Figma page `313:2` (Arcadia design systems). This is a planning inventory, not a new router or an approved selection of design variants.

## Evidence and interpretation

Routes come from `web/src/app/router.tsx` and `web/src/app/routes/{student,teacher,admin}.tsx`. Frame IDs and descriptions come from the supplied board’s metadata and overview screenshot. Descriptive labels below are assigned for readability: many Figma frames are actually named `arcadia-branded-website`. These are candidate mappings based on visible content, not confirmation that a frame is final. Detailed design context and individual screenshots must be inspected when implementing each selected screen.

- **Candidate:** an apparent screen-level counterpart exists.
- **Partial:** a panel or related screen exists, but it does not cover the entire old page.
- **Unmapped:** no dedicated counterpart was identified on this page; this does not prove none exists elsewhere in the file.
- Preserve existing URL contracts as the migration baseline, including parameters, query strings and role guards. This inventory does not add or remove product routes.

## Figma frame catalog

| ID | Descriptive label | Frame | Observed contents |
|---|---|---|---|
| F01 | Color Guide | [313:350](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=313-350) | Palette and color-pairing guidance. |
| F02 | Type Guide | [313:462](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=313-462) | Typography scale; SF Display Pro and rounded labels. |
| F03 | Icon Library | [313:581](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=313-581) | Icon reference. |
| F04 | Components | [313:808](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=313-808) | Shared component reference. |
| P01 | Homepage variants | [316:1549](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=316-1549) | Level selection, seven AI tools, statistics and footer. |
| P02 | Homepage alternative | [398:1974](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=398-1974) | Another level-selection homepage; selection unresolved. |
| P03 | Public role-selection variant | [345:877](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=345-877) | Teacher/student entry and marketing sections. |
| P04 | Public role-selection variant | [356:456](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=356-456) | Teacher/student entry and marketing sections. |
| P05 | Register your school | [341:609](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=341-609) | School intake form and onboarding explanation. |
| P06 | School registration alternative (named login-page) | [370:1075](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=370-1075) | School intake content despite the frame name. |
| A01 | Login | [341:496](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=341-496) | Centered authentication layout. |
| A02 | Login alternative | [357:1026](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=357-1026) | Authentication layout with public navigation. |
| A03 | Registration | [341:540](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=341-540) | Registration form. |
| A04 | Registration alternative | [357:1070](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=357-1070) | Registration layout with public navigation. |
| S01 | Student dashboard | [398:1764](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=398-1764) | Subjects, study streak, upcoming work and AI entry. |
| S02 | Student dashboard alternative | [357:745](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=357-745) | Subject progress grid and upcoming work. |
| S03 | Subject/book overview | [388:1536](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=388-1536) | Subject header, books, AI shortcuts and upcoming work. |
| S04 | Book/unit index | [358:1451](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=358-1451) | Unit list, AI shortcuts and upcoming work. |
| S05 | Reader and AI assistant | [358:1380](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=358-1380) | Chapter navigation, document area, page controls and chat. |
| S06 | Reader alternative | [466:2170](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=466-2170) | Alternate reader and assistant composition. |
| T01 | Teacher dashboard | [358:1285](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=358-1285) | Class cards and upcoming activities. |
| T02 | Recent resources panel | [360:567](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=360-567) | Study guide and rubric links; a detached panel, not a full materials page. |
| S07 | AI entry panel | [359:1598](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=359-1598) | Detached Explora con IA panel. |
| D01 | Admin dashboard | [358:1329](https://www.figma.com/design/pjc8R555rq1sIhzvz8QzRK/ArcadIA?node-id=358-1329) | School totals, charts, active classes and recent activity. |

## Public and authentication routes

Source paths below are relative to `web/src/`.

| Existing route | Current page/source | Mapping | Notes |
|---|---|---|---|
| `/` | features/site/HomePage.tsx | Candidate: P01–P04 | Choose between level-selection and role-selection homepage variants. |
| `/secundaria` | features/site/PublicPages.tsx → SecundariaPage | Partial: P01/P02 | Level entry cards exist; no dedicated detail page identified. |
| `/preparatoria` | features/site/PublicPages.tsx → PreparatoriaPage | Partial: P01/P02 | Level entry cards exist; no dedicated detail page identified. |
| `/precios` | features/site/PublicPages.tsx → PricingPage | Unmapped | Retain route pending its design. |
| `/contacto` | features/site/PublicPages.tsx → ContactPage | Partial: P05/P06 | School intake is related but is not automatically a replacement for contact. |
| `/privacidad` | features/site/PublicPages.tsx → PrivacyPage | Unmapped | Footer links do not constitute a legal-page design. |
| `/terminos` | features/site/PublicPages.tsx → TermsPage | Unmapped | Footer links do not constitute a legal-page design. |
| `/ingresar` | features/auth/LoginPage.tsx | Candidate: A01/A02 | Preserve authentication and next-destination behavior. |
| `/registro` | features/auth/RegisterPage.tsx | Candidate: A03/A04 | Map fields to existing invite-code registration behavior. |

## Estudiante routes

| Existing route | Current page/source | Mapping | Availability / notes |
|---|---|---|---|
| `/estudiante` | features/home/StudentHome.tsx → StudentHome | Candidate: S01/S02 | Select dashboard variant; progress metrics need real data mapping. |
| `/estudiante/agentes` | features/agents/AgentsPage.tsx → AgentsPage | Partial: S03–S06 | AI entry panels exist; no dedicated full agent-list counterpart identified. |
| `/estudiante/agentes/evalua` | features/agents/EvaluaPlaceholder.tsx → EvaluaPlaceholder | Partial: P01/P02 | Marketing tool mention only; existing placeholder remains feature-gated. Feature gate: `agent_evalua`. |
| `/estudiante/agentes/:agent` | features/agents/AgentPage.tsx → AgentPage | Partial: S05/S06 | Embedded chat counterpart; retain standalone deep links until navigation is decided. |
| `/estudiante/explorar` | features/explore/ExplorePage.tsx → ExplorePage | Partial: S01–S03 | Subject grids/book panels overlap this catalog; subject-to-book routing needs mapping. |
| `/estudiante/explorar/libro/:book` | features/explore/BookPage.tsx → BookPage | Candidate: S04; related S03 | Existing book table of contents maps to the unit index. |
| `/estudiante/explorar/libro/:book/unidad/:unitId` | features/explore/UnitPage.tsx → UnitPage | Candidate: S05/S06 | Current UnitPage is scoped chat; document viewer is additional functionality. Preserve nombre/materia query context. |
| `/estudiante/trabajo` | features/work/WorkPage.tsx → WorkPage | Partial: S01–S04 | Upcoming-work panels do not replace a full work list. |
| `/estudiante/trabajo/tarea/:id` | features/work/StudentAssignmentPage.tsx → StudentAssignmentPage | Unmapped | Assignment details and submission flow need a dedicated design. |
| `/estudiante/trabajo/quiz/:id` | features/quizzes/QuizPage.tsx → QuizPage | Unmapped | Timed quiz flow; deferred in live MVP. Live MVP renders DeferredPage instead. |
| `/estudiante/perfil` | features/profile/StudentProfilePage.tsx → StudentProfilePage | Unmapped | Schedule and question-history page. |

## Docente routes

| Existing route | Current page/source | Mapping | Availability / notes |
|---|---|---|---|
| `/docente` | features/home/TeacherHome.tsx → TeacherHome | Candidate: T01 | Dashboard classes and upcoming activities. |
| `/docente/tareas` | features/assignments/AssignmentsPage.tsx → AssignmentsPage | Unmapped | No dedicated screen identified. |
| `/docente/tareas/nueva` | features/assignments/NewAssignmentPage.tsx → NewAssignmentPage | Unmapped | No dedicated screen identified. |
| `/docente/tareas/:id` | features/assignments/ReviewPage.tsx (mock); features/mvp/ReviewPage.tsx (live MVP) → ReviewPage | Unmapped | No dedicated screen identified. |
| `/docente/tareas/:id/lote` | features/batch/BatchGradingPage.tsx → BatchGradingPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. |
| `/docente/clases` | features/classes/TeacherClassesPage.tsx → TeacherClassesPage | Partial: T01 | Dashboard class cards only; no complete class-list frame identified. |
| `/docente/clases/:id` | features/classes/TeacherClassPage.tsx → TeacherClassPage | Unmapped | No dedicated screen identified. |
| `/docente/clases/:id/sesion` | features/classes/LiveSessionPage.tsx → LiveSessionPage | Unmapped | No dedicated screen identified. |
| `/docente/alumnos/:id` | features/classes/StudentDetailPage.tsx → StudentDetailPage | Unmapped | No dedicated screen identified. |
| `/docente/quizzes` | features/quizzes/QuizzesPage.tsx → QuizzesPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. |
| `/docente/quizzes/nuevo` | features/quizzes/NewQuizPage.tsx → NewQuizPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. |
| `/docente/quizzes/:id` | features/quizzes/QuizReviewPage.tsx → QuizReviewPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. |
| `/docente/conceptos` | features/concepts/ConceptsPage.tsx → ConceptsPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. |
| `/docente/materiales` | features/materials/MaterialsPage.tsx → MaterialsPage | Partial: T02 | Recent-resource links only; upload/list management is not designed. Feature gate: `materials`. |
| `/docente/presentaciones` | features/decks/DecksPage.tsx → DecksPage | Unmapped | No dedicated screen identified. Feature gate: `slides`. |
| `/docente/presentaciones/:id` | features/decks/DeckEditorPage.tsx → DeckEditorPage | Unmapped | No dedicated screen identified. Feature gate: `slides`. |
| `/docente/notas` | features/notes/NotesPage.tsx → NotesPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. |
| `/docente/monitor` | features/insights/MonitorPage.tsx → MonitorPage | Unmapped | No dedicated screen identified. |
| `/docente/tendencias` | features/insights/TrendsPage.tsx → TrendsPage | Unmapped | No dedicated screen identified. Feature gate: `trends`. |
| `/docente/preguntas` | features/insights/TopicsPage.tsx → TopicsPage | Unmapped | No dedicated screen identified. Feature gate: `topics`. |
| `/docente/limites` | features/insights/TeacherLimitsPage.tsx → TeacherLimitsPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. |
| `/docente/lecciones` | features/lessons/LessonsPage.tsx → LessonsPage | Unmapped | No dedicated screen identified. Feature gate: `lessons`. |
| `/docente/lecciones/:id` | features/lessons/LessonEditorPage.tsx → LessonEditorPage | Unmapped | No dedicated screen identified. Feature gate: `lessons`. |
| `/docente/exportar` | features/exporter/ExportPage.tsx → ExportPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. |

## Admin routes

| Existing route | Current page/source | Mapping | Availability / notes |
|---|---|---|---|
| `/admin` | features/home/AdminHome.tsx → AdminHome | Candidate: D01 | Dashboard totals/charts require data-contract mapping. |
| `/admin/usuarios` | features/admin/UsersPage.tsx → UsersPage | Partial: D01 | Enrollment/summary content only; no full user-management design. |
| `/admin/consentimiento` | features/admin/ConsentFormPage.tsx → ConsentFormPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. |
| `/admin/clases` | features/admin/ClassesPage.tsx (mock); features/mvp/ClassesPage.tsx (live MVP) → ClassesPage | Partial: D01 | Assign-classes action only; no full management-page design. |
| `/admin/clases/:id` | features/admin/ClassDetailPage.tsx (mock); features/mvp/ClassesPage.tsx (live MVP) → ClassDetailPage | Unmapped | No dedicated screen identified. |
| `/admin/limites` | features/admin/CapsPage.tsx → CapsPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. |
| `/admin/analitica` | features/admin/AnalyticsPage.tsx → AnalyticsPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. |
| `/admin/aprendizaje` | features/admin/InsightsPage.tsx → InsightsPage | Unmapped | No dedicated screen identified. Feature gate: `learning_insights`. |
| `/admin/libros` | features/textbooks/TextbooksPage.tsx → TextbooksPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. |
| `/admin/libros/revision` | features/textbooks/StaffReviewPage.tsx → StaffReviewPage | Unmapped | No dedicated screen identified. Live MVP renders DeferredPage instead. Staff-only navigation entry. |

## Shared, development and system routes

| Existing route/state | Current source | Mapping / treatment |
|---|---|---|
| `/estudiante/cuenta`, `/docente/cuenta`, `/admin/cuenta` | features/auth/AccountPage.tsx | Unmapped account-settings page; account menu is only a related element. |
| `/estudiante/*`, `/docente/*`, `/admin/*`, global `*` | app/pages/SystemPages.tsx → NotFound | Unmapped 404 state. |
| `/dev/tokens` | app/dev/TokensPage.tsx | F01/F02; development-only token reference. |
| `/dev/ui` | app/dev/UiPage.tsx | F03/F04; development-only component reference. |
| Route failures | app/pages/SystemPages.tsx → RouteError | Unmapped error state; not a standalone URL. |
| Loading fallback | ui/QueryState.tsx and shared UI exports | Apply selected tokens; not a standalone URL. |
| Feature `soon` / `off` | flags/ComingSoonPage.tsx, flags/FeatureGate.tsx | Preserve availability semantics; no dedicated frame identified. |
| Live-MVP deferred routes | features/mvp/DeferredPage.tsx | Preserve availability semantics; no dedicated frame identified. |
| Student privacy acknowledgement | features/privacy/PrivacyNotice.tsx | Unmapped required overlay, not a standalone URL. |

`MVP_MODE` is enabled when `PUBLIC_API_MOCKS !== '1'`. Feature-gated routes additionally depend on school flags. A Figma link or card does not establish that its destination is available.

## Shared layout mapping

| Current area | Figma counterpart | Migration consideration |
|---|---|---|
| features/site/SiteLayout.tsx | Public headers and footers in P01–P06 | Select consistent header/footer variant. |
| features/auth/AuthLayout.tsx | A01–A04 | Choose public-header versus standalone form composition. |
| app/shell/AppShell.tsx, nav.ts, AccountMenu.tsx, LanguageSelect.tsx | Horizontal navigation/account area in S01–S06, T01, D01 | Current desktop sidebar/mobile bottom navigation must be reconciled with all role destinations. |
| ui/*, ui/tokens.css, ui/global.css | F01–F04 | Reuse component behavior while aligning visual styling. |
| features/agents/AgentChat.tsx | Assistant in S05/S06 | Preserve API/error/limit behavior; map tabs and contextual prompts. |

## New or unresolved design concepts

1. **School registration (P05/P06):** no dedicated existing school-registration route. Decide whether this extends contact or becomes a separate page, then map submission fields and backend support.
2. **Subject → books → units (S01–S04):** the current catalog uses book-based paths. Determine whether a subject-level route is needed without breaking book links.
3. **Document reader (S05/S06):** existing UnitPage supplies chat, not the depicted document viewer. Establish document source/access, page navigation, zoom/search behavior and assistant context before implementation.
4. **Metrics and notification controls:** map completion percentages, participation, activity and notifications to supported data; Figma example values must not become production facts.
5. **Agent names:** the existing catalog supports explica, resumia, destaca, planifica and busca; Evalúa is a gated placeholder. Marketing frames also mention Pregunta and AnálisisIA. Resolve naming and availability before wiring controls.
6. **Variants:** P01–P04, P05/P06, A01/A02, A03/A04, S01/S02 and S05/S06 remain unselected. Frame placement and IDs do not establish precedence.
7. **Mobile/tablet and states:** the identified main screen frames are desktop width 1440. Map any additional responsive frames, or agree adaptations, plus loading/error/empty/disabled/focus states.
8. **Unmapped pages:** retain their route contracts in this inventory; do not silently remove them or invent complete layouts. Their implementation scope remains to be established.

## Suggested sequence

Choose exact frames → visual tokens and common components → public/auth pages → role navigation → student dashboard/catalog/reader → teacher/admin dashboards → remaining explicitly scoped pages → browser review and relevant existing checks.

## Re-audit: URL and behavior contracts

The machine-readable companion `route-contracts.json` contains **59 named route patterns**: 9 public/auth, 11 student, 24 teacher, 10 admin, 3 role-specific account routes and 2 development routes. Four catch-all patterns and non-route UI states are listed separately above. `node temp/scripts/check-routes.mjs` compares this snapshot and documentation against the current `web` router. This protects the inventory; it does not implement these routes in v2 yet.

| URL behavior | Existing implementation contract |
|---|---|
| `/ingresar?next=…` | RequireRole encodes the original pathname and search; successful login uses safeNext for the user's role. Preserve same-role destinations and reject external destinations. |
| `/registro?next=…` | An already authenticated visitor uses RedirectIfAuthed/safeNext; a newly registered user currently goes to roleHome. Do not promise that fresh registration honors next. |
| `/estudiante/explorar/libro/:book/unidad/:unitId?nombre=…&materia=…` | Preserve encoded identifiers, display name, subject context and scoped agent chat behavior. |
| `/docente/tareas/nueva?classId=…` | Preselect the class from the incoming link. |
| `/docente/tareas/:id?entrega=…` | Select a submission in the non-MVP review implementation; live MVP uses a different review page. |
| `/docente/quizzes/:id?intento=…` | Select an attempt in the quiz-review implementation; this route is deferred in live MVP. |
| Direct navigation and refresh | Keep SPA fallback for deep links and role-based access control when product routes are migrated. |
| `/` and `/index.html` hosting behavior | Existing Worker server-renders the public homepage; this is a hosting behavior, not an additional React route. Restore equivalent serving behavior during the public-site/hosting work. |
| `/og.jpg`, `/robots.txt`, `/sitemap.xml` | Existing public assets/SEO endpoints, not React pages. Keep them in the eventual hosting migration checklist. |

### Non-page interactions to preserve

- **English / Español:** all migrated screens and controls must follow the selected locale. Add the language toggle to user settings (`/estudiante/cuenta`, `/docente/cuenta`, `/admin/cuenta`), persist the preference, and preserve existing URL paths. Detailed requirements are in `DESIGN_FOUNDATION.md`.

- Login's forgot-password action opens an informational dialog; there is no existing password-reset route to map. Account settings include password changes.
- Account menu, language selection, demo controls, privacy acknowledgement, confirmation dialogs, toasts and form validation are existing UI behavior, even without dedicated Figma screens.
- Class creation/editing, roster imports, invitation codes and user dialogs are embedded workflows, not separate URLs. Dashboard cards do not supply their designs.
- Feature flags and live-MVP deferred pages control both navigation and route behavior; the redesign must not accidentally enable them.

### Design coverage and pending choices

The supplied `313:2` page was re-read, including detached panels. It still has the same 18 principal product-screen frames plus the four guide frames; the two detached functional panels above expand the catalog to 24 references. Mood boards, duplicate decorative fragments, and loose stock images are visual references, not additional routes. The document's top-level-page listing returned only `Logo` during this audit despite direct access to `313:2`, so coverage claims remain scoped to the supplied page, not the entire Figma file.

The foundations can proceed from guides F01–F04. Page variants are still undecided: P01–P04 (homepage), P05/P06 (school intake), A01/A02 (login), A03/A04 (registration), S01/S02 (student dashboard), S05/S06 (reader). No variant has been silently declared final. Choose each target before implementing that page.

The component board adds input (8px), compact-button (10px) and card (16px) radii, mint tags and an 8% card shadow. The Type Guide includes mobile typography values, but no complete mobile product-screen counterparts were identified. The initial foundation preview applies mobile type at 768px as an explicit implementation choice.

## Step 3 implementation — 2026-10-17

Selected P04 `356:456`, A02 `357:1026`, A04 `357:1070` and P06 `370:1075` from **Arcadia design systems**. Public/auth routes now render product pages in `web-v2`; general contact remains `/contacto`, while `?tipo=escuela` selects the school-intake layout. Role-card links use `/ingresar?next=...` and do not grant a role. Invite registration keeps its existing API and role-home redirect.

All named role URLs remain reserved behind role guards and show a migration placeholder until their step. `/{role}/cuenta` is available with profile, password change, logout and persisted language selection. Product localization is implemented in English and Spanish. No unavailable dashboard or proposed school-creation capability is represented as working.

School intake maps into the existing proposed contact contract, with additional fields in the message. The endpoint must confirm `{ok:true}`; errors preserve form values. Live delivery has not been verified. Footer social marks have no account destinations supplied and remain decorative. Pricing/legal/level layouts are adaptations of existing content, not newly selected Figma designs. Legal text remains explicitly draft.
