# ArcadIA: Architecture Decisions and Growth Plan

Decision date: September 20, 2026

Status: Agreed target architecture; migration has not been implemented.

This document records the structural decisions made during the architecture discussion, the changes they imply for the existing system, and a possible growth path. It does not describe the current production deployment as already migrated. Future capabilities and infrastructure changes below are proposals, not commitments to build them immediately.

The detailed table definitions and migration mappings are in [the PostgreSQL schema contract](POSTGRES_SCHEMA.md). Existing SQLite tables retain their structure and stored representations through the documented PostgreSQL engine translations. New membership, file, catalog/version, mapping, and job tables are additive; they do not replace existing columns or tables.

## 1. Context and goals

ArcadIA is a curriculum-grounded learning platform for students, teachers, and school administrators. Its core value is connecting learning activities and AI assistance to the correct textbook, subject, grade, and school context.

The planning assumptions are:

- Web first, including mobile access through a responsive browser application.
- Approximately 100 active users in the next few months, potentially thousands within a few years.
- Three textbooks currently in use, as reported by the project owner. Bundled repository content is not a reliable count of the live production catalog.
- A team with stronger React/web experience than native mobile experience.
- Low initial operating cost, without tying application logic unnecessarily to a hosting provider.
- An eventual interest in AWS, with migration driven by actual needs and economics.

User count alone does not determine capacity. Concurrent classroom activity, AI calls per interaction, textbook ingestion volume, and background grading bursts also matter.

## 2. Agreed decisions

| Area | Decision | Architectural reason |
| --- | --- | --- |
| Client platform | Responsive web application | Supports desktop and mobile browsers with one primary frontend. |
| Frontend technology | React DOM + TypeScript, built with Rsbuild | Aligns with team experience and browser-native interfaces. Rsbuild uses Rspack underneath. |
| Authenticated rendering | Client-side rendering | Student, teacher, and administrator workflows run in the browser and use the API. |
| Public homepage rendering | Server-side rendering | Public content has an independently rendered entry point. This means actual SSR, not merely build-time prerendering. |
| Frontend hosting | Cloudflare | Hosts frontend assets and the public rendering entry point. |
| Backend technology | Retain Bun + Hono | Preserve the existing API foundation while changing its data and execution boundaries. |
| Backend hosting | Render for now | Keeps application compute close to the selected database and background execution. |
| Backend structure | Modular monolith | One logical backend, with clear internal responsibilities; no initial microservice split. |
| Relational database | Managed PostgreSQL on Render | Replaces SQLite and provides the main system of record. |
| Database coupling | Standard PostgreSQL interfaces behind a data-access boundary | Allows the database host to change without changing product behavior throughout the codebase. |
| Textbook content | PostgreSQL for metadata and extracted searchable chunks | Keeps curriculum relationships, permissions, and retrieval together. No separate MongoDB or DynamoDB service initially. |
| File storage | Cloudflare R2 | Stores original PDFs, images, and uploads separately from database records. |
| File access | Private objects with backend-authorized temporary access | The backend decides access; object storage serves file bytes. |
| Search | PostgreSQL full-text search first | Start with curriculum-scoped text retrieval; add embeddings if evaluation establishes a need. |
| Background work | Separate background execution on Render | Imports and bulk grading must not depend on a browser connection or API process remaining alive. |
| School isolation | Shared database with backend-enforced school scope | Centralized operation with explicit authorization boundaries. |
| AI access | Retain OpenRouter for now | Avoid an unnecessary integration migration at the current scale. |
| AI coupling | Internal provider adapter shared by the API and workers | Preserve the ability to call direct providers or another gateway later. |
| Public/application boundary | Keep public homepage rendering independent of private application data wherever possible | Avoid coupling public availability and caching to authenticated workflows. |

The exact Render background execution product is not fully settled. Render Workflows was the preferred managed option discussed; a conventional Render background worker remains the portability-oriented alternative. The confirmed decision is to keep this execution on Render for now.

## 3. Target system structure

```mermaid
flowchart TD
    Browser[Desktop or mobile browser] --> Cloudflare[Cloudflare frontend hosting]
    Cloudflare --> Home[Public homepage SSR]
    Cloudflare --> App[React DOM client application]
    App --> API[Render: Bun + Hono API]
    API --> Data[Data-access boundary]
    Data --> PG[(Render PostgreSQL)]
    API --> Jobs[Durable job submission]
    Jobs --> Worker[Render background execution]
    Worker --> Data
    API --> Files[File-access boundary]
    Worker --> Files
    Files --> R2[Cloudflare R2]
    API --> AI[Internal AI adapter]
    Worker --> AI
    AI --> OpenRouter[OpenRouter]
    OpenRouter --> Models[Selected model providers]
    API -. Authorizes temporary file access .-> Browser
    Browser -. Authorized file transfer .-> R2
```

The data-access, file-access, AI, and job-submission boxes are logical boundaries. They do not each require a separate deployed service.

### Frontend boundary

The authenticated application is a React DOM browser application. It owns presentation, navigation, and interactive UI state, while the backend owns authorization and durable business state.

The public homepage has a server-rendered entry point on Cloudflare, expected to use a Worker. Rsbuild is the build tool, not a complete SSR framework; its server and browser outputs will need an appropriate rendering integration. The exact integration is an implementation decision.

Public caching must not expose personalized application data. The public homepage should remain usable independently of private database queries where its content permits that separation.

### Backend boundary

Keep one modular backend with responsibilities for:

- Identity, school membership, and access control.
- Classes, learning activities, submissions, and teacher review.
- Textbook catalog, curriculum relationships, and retrieval.
- AI orchestration, model selection, and response validation.
- File authorization and background job coordination.

The worker can share backend modules while deploying independently from the HTTP API. Separate deployment protects interactive requests from heavy processing; it does not require splitting business logic into microservices.

### Database boundary

PostgreSQL is the system of record for users, schools, memberships, classes, assignments, quizzes, submissions, textbook metadata, searchable chunks, and durable processing status. The migration first preserves the existing table schemas. New tables add explicit memberships, version links, object references, and job state without restructuring the legacy tables; backfill and coordinate application reads/writes before enabling these capabilities.

The browser never connects directly to PostgreSQL. Background tasks access it through the same application rules and data-access boundary as the API.

Use a standard connection configuration, versioned database migrations, and portable PostgreSQL capabilities. Hosting credentials and endpoints belong in deployment configuration. Avoid requiring Render-specific database APIs for normal application behavior.

Loose coupling makes a host migration easier; it does not eliminate data transfer, connection management, extension compatibility checks, or cutover work.

### File and textbook boundary

R2 stores file bytes. PostgreSQL stores references to those objects, ownership, access scope, textbook versions, curriculum associations, extracted chunks, and source-page references.

Textbooks should distinguish shared curriculum material from school-private uploads. Versions and stable source references support citations and prevent replacing a PDF from silently changing the meaning of existing learning records.

The backend authorizes temporary file access. Authorized transfers can go directly between the browser and R2, avoiding unnecessary API traffic. Objects do not become public simply because their identifiers appear in database records.

R2 object operations and PostgreSQL transactions are separate. Ingestion needs explicit processing states and recovery for partial completion rather than assuming that a file upload and database update succeed atomically.

### AI boundary

OpenRouter remains the external AI integration for now. The repository currently defaults to `openai/gpt-4o-mini`; individual calls can override that choice. Keeping OpenRouter does not lock in one model forever.

ArcadIA retains ownership of retrieval, prompts, curriculum scope, authorization, grading rules, and saved results. Provider-specific request formats stay behind the internal adapter.

The API and workers use this same boundary. A future move to direct OpenAI, Anthropic, Gemini, or an AWS-hosted model endpoint should not require redesigning student and teacher workflows. Model changes still require quality evaluation; API compatibility does not establish equivalent grading or teaching behavior.

## 4. What changes from the existing repository

| Existing area | Planned change | What can be retained |
| --- | --- | --- |
| `expo/`: React Native, Expo, and React Native Web | Replace the web frontend with React DOM + TypeScript + Rsbuild, including browser routing and DOM components | Product flows, reusable non-UI logic, API contracts, and applicable state-management patterns |
| Existing frontend entry and rendering | Separate public homepage SSR from the client-rendered authenticated application | Branding, public content, and role-specific navigation concepts |
| `backend/`: Bun + Hono | Keep the framework and runtime; introduce clearer data, file, AI, and job boundaries | Route behavior and existing business rules where correct |
| `backend/src/db/client.ts` and direct SQLite access across routes/services | Replace SQLite-specific access, schema handling, and search with PostgreSQL-backed equivalents and versioned migrations | Existing records, identifiers, relationships, and historical results |
| File content stored in database fields or local paths | Copy durable files to R2 and add object-reference tables; serve verified objects through the file adapter | Existing attachment table schema, imported payloads, identifiers, and ownership relationships |
| SQLite FTS and related retrieval logic | Use PostgreSQL full-text search while retaining grade, subject, discipline, and unit scope | Curriculum filtering and source-grounding intent |
| Startup imports and ingestion scripts | Move heavy processing toward explicit, recoverable background tasks | Parsing and content transformation logic that remains applicable |
| In-process AI concurrency queue | Keep request-level throttling as needed; introduce durable jobs for asynchronous workloads | Existing AI task logic and OpenRouter integration |
| `e2e/` and backend verification | Adapt coverage to the new frontend and persistence layer | End-to-end student/teacher scenarios and business invariants |

The current README describes production as running on Render. Earlier public checks established Cloudflare DNS/proxy involvement, but did not prove that the existing frontend origin is already hosted on Cloudflare. Cloudflare frontend hosting is the selected target; the current deployment topology must be confirmed during migration.

Changing the database and frontend are real migrations. They are not accomplished by replacing a connection string or changing a build command.

## 5. Principal runtime flows

### Interactive student assistance

1. The browser sends an authenticated learning request to the API.
2. The backend checks school/class access and resolves curriculum scope.
3. Retrieval selects relevant textbook chunks from PostgreSQL.
4. The AI adapter sends the necessary context through OpenRouter.
5. The API returns or streams the response and persists applicable records.

Routine tutoring can remain on the interactive API path. Not every AI call needs to become a background job.

### Textbook ingestion

1. An authorized upload stores a source file in R2 and establishes its metadata and processing state.
2. The backend submits a durable job referencing the file and textbook version.
3. Background execution extracts content, forms chunks, and writes searchable records and source references.
4. The job records success or a recoverable failure; only a successfully prepared version becomes available for retrieval.

Large file bytes should not be embedded in job messages. Retries must not duplicate the catalog or publish incomplete versions.

### Bulk grading

1. The API authorizes the teacher's request and records the grading job.
2. Background execution processes submissions with bounded AI concurrency.
3. Results and progress are saved so work can resume after interruptions.
4. The teacher reviews the results through the application.

Preserve the existing separation between AI-generated draft results and released student-visible results. Retries must not silently overwrite released grades. The product's default automatic-release policy remains a separate decision.

## 6. Migration approach

The [migration contract](MIGRATION_CONTRACT.md) provides the implementation checklist, interface boundaries, two-engineer split, and completion criteria. This is proposed work, not a completed migration.

Production data is little to none, as clarified on September 21. Start frontend and PostgreSQL work in parallel; no extended audit phase or dual-write system is needed. Preserve any useful existing records with a snapshot and small import.

1. Build the React DOM foundation and PostgreSQL foundation in parallel.
2. Connect one complete teacher/student workflow early, then finish remaining working features and textbook retrieval.
3. Move durable files to R2 and ingestion/bulk grading to Render background execution.
4. Finish the public homepage SSR, Cloudflare deployment, and responsive browser behavior.
5. Verify the core workflows, perform the small data import, and switch production routing with a recoverable previous deployment.

Plan for 4–6 weeks with two full-time engineers, with 6–8 weeks if redesign or existing defects expand scope. Bun + Hono and OpenRouter remain in place. Prototype completion and unrelated product changes are excluded.

## 7. Growth plan

### Initial stage: approximately 100 active users

Operate Cloudflare frontend hosting, the Render API, Render PostgreSQL, Render background execution, R2, and OpenRouter. Keep a single logical backend and one primary database.

Measure request latency, concurrent activity, database connections and query time, background queue age, AI token use, and cost per completed learning activity. These measurements establish when a change is worthwhile.

### Growing usage: hundreds to thousands of users

Make targeted changes when measurements justify them:

| Observed pressure | Potential response |
| --- | --- |
| Interactive API latency or CPU pressure | Increase API capacity, then consider multiple API instances with shared durable state |
| Database connection or query pressure | Add appropriate pooling, improve queries/indexes, and resize PostgreSQL before adding another database system |
| Background work takes too long to start | Increase worker concurrency or separate ingestion and grading execution capacity |
| A classroom grading burst delays other jobs | Introduce workload priorities and per-school concurrency controls |
| Retrieval misses relevant textbook passages | Evaluate hybrid lexical/vector retrieval, potentially using PostgreSQL vector support before adding a separate search service |
| Repeated reads create measurable load | Introduce targeted caching with explicit invalidation and school-aware keys |
| AI costs grow faster than useful activity | Improve retrieval/context size, evaluate task-specific models, and use caching or provider batch services where appropriate |
| Availability requirements become stricter | Evaluate database high availability, additional API instances, and stronger recovery objectives |
| Reporting competes with application traffic | Consider replicas or a separate analytics destination when the reporting workload warrants it |

Thousands of users do not automatically require microservices, MongoDB, DynamoDB, or Snowflake. No such migration is currently planned.

### Eventual AWS migration

AWS remains a future direction, with no fixed user-count threshold or date. Evaluate it when operational requirements, consolidation benefits, pricing, or scale justify migration effort.

| Current responsibility | Possible AWS destination | Migration boundary |
| --- | --- | --- |
| Render PostgreSQL | Amazon RDS for PostgreSQL; evaluate Aurora PostgreSQL only if warranted | Standard PostgreSQL access, migrations, and data transfer |
| Render API | A managed container deployment such as ECS/Fargate | Backend packaging and deployment configuration |
| Render background execution | SQS + Lambda for bounded tasks; container workers for longer/heavier tasks; workflow orchestration if needed | Job submission and task-execution adapters |
| R2 files | S3 if consolidation is beneficial | Object-storage adapter, object transfer, and signed-access behavior |
| OpenRouter | Retain OpenRouter, adopt direct providers, or evaluate Bedrock | Internal AI adapter and model evaluation |
| Cloudflare frontend | Can remain on Cloudflare | Stable API contract and domain configuration |

An AWS backend migration does not require moving the frontend, object storage, and AI integration at the same time. R2 and S3 compatibility also does not guarantee identical behavior in every feature; migration requires validation.

### Retain Bun + Hono

Keep Bun + Hono as the backend runtime and HTTP framework for now. The frontend, database, storage, and background-processing migrations do not require replacing this foundation.

Keep business rules outside HTTP handlers and preserve documented API contracts, including authentication, errors, uploads, and streaming behavior. Maintain clear boundaries for database access, file storage, AI integration, and job submission so future hosting changes remain manageable.

Revisit the backend foundation only when measured limitations, required integrations, or operational needs justify the migration effort. User growth alone does not require a framework change.

## 8. What the mature product could look like

The intended product is one responsive browser application with coherent role-specific experiences:

- **Students:** see enrolled classes and assigned work; use explica, resumia, destaca, planifica, and busca against relevant textbook content; follow source citations; submit work; and view released feedback.
- **Teachers:** manage classes and assignments, use curriculum-grounded generation, track asynchronous processing, review draft grades, and release results deliberately.
- **School administrators:** manage school membership and access, administer private content, and understand school-level activity and resource use.
- **Public visitors:** reach a fast, server-rendered homepage explaining ArcadIA and providing an entry into the application.

As the platform grows, the same product could support a larger versioned textbook catalog, richer school reporting, evaluated semantic retrieval, and more differentiated AI models without changing its core boundaries.

These are a product direction, not a claim that every screen or capability is already complete. Some current routes are prototypes. Native iOS/Android applications, Ionic/Capacitor packaging, and offline synchronization are not part of the agreed initial architecture; they can be evaluated later if user needs support them.

## 9. Decisions intentionally left open

- The exact Render execution product: managed Workflows versus a continuously running background worker and durable queue.
- Initial database/API/worker sizing, region, availability objectives, and backup retention.
- The precise Cloudflare SSR integration and routing arrangement.
- Database driver/query library, migration tooling, and the new frontend directory layout.
- Whether browser authentication should move to HTTP-only cookie sessions; no authentication-provider replacement was selected.
- Specific model choices, escalation/fallback behavior, and AI spending limits. OpenRouter is retained, but the model catalog is not frozen.
- Embeddings, dedicated caching, analytics infrastructure, and AWS migration timing, all subject to demonstrated needs.

## 10. Reference points

Current repository reference points include `README.md`, `expo/package.json`, `backend/package.json`, `backend/src/db/client.ts`, and `backend/src/services/openai.ts`.

Provider documentation for later implementation and revalidation:

- [Rsbuild React support](https://rsbuild.rs/guide/framework/react) and [SSR support](https://rsbuild.rs/guide/advanced/ssr)
- [Cloudflare Workers static assets](https://developers.cloudflare.com/workers/static-assets/) and [R2 S3-compatible API](https://developers.cloudflare.com/r2/api/)
- [Render PostgreSQL](https://render.com/docs/postgresql-creating-connecting), [Workflows](https://render.com/docs/workflows), and [background workers](https://render.com/docs/background-workers)
- [PostgreSQL full-text search](https://www.postgresql.org/docs/current/textsearch-intro.html)
- [OpenRouter documentation](https://openrouter.ai/docs) and [pricing](https://openrouter.ai/pricing)
- [Render scaling](https://render.com/docs/scaling) and [Amazon ECS](https://aws.amazon.com/ecs/)

This document deliberately avoids fixing cloud prices or model prices into the architecture. Recheck rates and estimate costs from actual usage when choosing capacity or changing providers.
