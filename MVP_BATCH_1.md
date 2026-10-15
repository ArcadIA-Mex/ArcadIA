# First MVP batch — implementation and release status

October 13, 2026. Changes are local, uncommitted and undeployed.

## Connected product

Live API builds now expose accounts, individual user creation/invites/resets, admin single-teacher class setup and scheduling, student curriculum and five agents, history/usage, teacher classes/student detail/monitor, and the assignment workflow.

Assignments use the existing persisted backend behavior: generate/edit/publish → typed student submission → AI draft → explicit teacher review and release → student score and feedback. The live review page deliberately uses one review-and-publish action, without pretending that bonuses, structured rubrics or an intermediate approval state already exist. Teachers can rerun AI grading with text criteria. All AI assignment grades remain drafts until teacher action, even on retained assignments whose old `auto_release` flag was set.

Live builds show a smaller role navigation and gate deferred routes. Quizzes, file uploads, batch grading, roster import, explicit membership/multiple teachers, school cap configuration, materials, lessons, slides and advanced insights remain later batches. Their existing screens are retained because mock/demo builds still use them. The regular student work list excludes quizzes for this first batch.

The privacy summary is visible in the live student shell and dismissed per user/version for the browser session. **It is not persisted acknowledgement or parental consent evidence.** Those backend capabilities and finalized legal text remain prerequisites for school launch; unavailable consent/import controls are hidden rather than presented as working.

## Security and consolidation

- A private JWT secret of at least 32 bytes is required. The known development fallback is permitted only when explicitly running in development without a configured secret.
- Access tokens identify a persisted session with `jti`. Middleware checks session expiry, active user and password state and reloads current role/school/grade/group. Old stateless tokens are intentionally rejected: deployment requires users to sign in again.
- Sessions reuse the existing compatibility `sessions` table; its legacy `refresh_token_hash` field stores a SHA-256 fingerprint of the password hash. It never stores a password or raw access token. There is no refresh API, and the unused refresh-token signing helper was removed. Password changes invalidate matching old sessions; API deactivation deletes sessions so reactivation cannot revive them. Logout deletes the current session.
- Teachers cannot create classes and thereby claim other groups. Pedagogy/trends select only assigned school/group/subject prompts; subjectless activity is excluded. Old pedagogy caches are ignored unless marked with the new scope version. Debug analytics require admin access.
- Login and global IP buckets are separate. Production ignores caller-supplied forwarded IP headers unless `TRUST_PROXY=1`; enable that only behind a proxy which overwrites them. Review the deployment's real client-IP policy before opening school traffic.
- AI quota is reserved in a short transaction before dispatch. PostgreSQL uses a per-user advisory transaction lock; SQLite serializes the reservation. Explicit provider failures refund the reservation. A process crash may consume a pending reservation until the next calendar day; reconciliation is future operational work.
- Daily counters and reporting use Mexico City boundaries. SQLite report bucketing uses current Mexico City UTC−6; historical pre-2022 daylight-saving reports need a separate historical timezone treatment.
- Registration hashes passwords before acquiring the invite-consumption transaction. Reading student work no longer renumbers publications or takes write transactions.
- Assignment drafts and agent conversations are scoped to school/user. Draft arrays are reconciled to the current question count. Auth refresh responses from old sessions cannot restore a logged-out profile, and account switching clears unrelated query caches.
- Generated drafts retain their original class and source/unit metadata through publication. Changing classes clears the visible draft rather than publishing it into the newly selected class.
- Assignment grading sends a generic student label rather than unnecessary student names to the AI provider.
- `/health` remains liveness. `/ready` verifies curriculum/content presence for all six supported grades and returns 503 if incomplete. It does not certify FTS integrity, AI provider availability or data correctness.
- Live production builds require an explicit valid `PUBLIC_API_URL`; an omitted URL no longer silently compiles localhost as the deployment target.

## Cleanup performed

Removed the five root curriculum JSON files only after SHA-256 comparison showed exact copies in `backend/indices/grade-8`. The importer resolves indices from `backend/indices`, and repository reference searches found no consumers of the root copies. The teacher guide copy differed only in filename, not content.

Removed `expo/bun.lock`: Expo installation/CI uses `expo/package-lock.json` and npm. Removed unused refresh-token generation and read-time quiz-renumbering helpers and corrected their stale comments.

Preserved `expo/` and `rork.json`: the native app, Rork scripts and Expo CI are still functional consumers. Preserved root `e2e/`: it is the separate real-provider diagnostic suite. Preserved deferred web screens: they power demos and later batches. Preserved the user's pre-existing untracked roadmap/audit/CSS work.

## Verification

| Check | Result |
|---|---|
| Backend unit/integration/lifecycle | 208 passed, 4 skipped; 645 assertions |
| Web TypeScript and ESLint | Passed |
| Web unit/integration | 175 passed across 29 files |
| Existing mock browser/accessibility/responsive suite | 43 passed |
| New real-API browser classroom test | Passed; in-memory SQLite, mocked AI, no MSW |
| Production client/Worker build with explicit API URL | Passed |
| Cloudflare Worker packaging dry run | Passed; no deployment |
| Production build without API URL | Rejected as intended |
| Git whitespace/error check | Passed |

The new browser test exercises class creation/schedule, generated assignment publication, curriculum, agents → monitor, account switching, independent drafts/chat histories, submission, draft withholding, teacher score override/release, student results, deferred quiz routing, and serious/critical axe checks on the live review page. It asserts no failed API responses in the successful workflow. Playwright artifacts use separate directories so concurrent suites do not delete one another's traces.

CI now requires the existing browser job in `CI required`. That job installs locked backend dependencies and runs the live-API MVP browser workflow as well as the mock suite. PostgreSQL workflow assertions were updated for revoked password-change sessions, restricted debug routes and teacher-only grade release.

**PostgreSQL verification remains pending:** the local installation is PostgreSQL 14.19, while migration tooling requires 15+. A disposable local attempt was rejected at that version guard; the resulting workflow failures do not validate PostgreSQL behavior. Its temporary server was stopped. CI's configured PostgreSQL 16 service must verify the updated workflows before merge.

## Reproduce

```sh
cd backend
bun install --frozen-lockfile
bun test

# In a separate shell, from the repository root:
cd web
npm ci
npm run typecheck
npm run lint
npm test
npm run e2e
npm run e2e:mvp
PUBLIC_API_URL=http://localhost:3001 npm run build
```

`e2e:mvp` requires Bun on PATH, or an absolute `BUN_BIN` override. It starts a disposable API on 3321 and the live web app on 4311; it does not reuse existing servers. Never substitute production data or vendor keys for this harness.

## Release gates still open

1. Review and merge these changes after PostgreSQL 16 CI succeeds. Deploy backend and web together; older stateless sessions will require re-login.
2. Set a strong deployment JWT secret, reviewed API URL, mocks-off build, allowed origins and verified proxy/IP configuration. No live configuration was changed here.
3. Smoke the deployed accounts, role scopes and assignment loop with designated records and the real AI provider. Verify retained content and `/ready` for the intended supported grades.
4. Implement durable privacy acknowledgement/consent handling, finalize the legal notice and school policy, and record backup/restore evidence before a school pilot.

After those gates, the next integration batch can add basic multiple-choice quizzes, followed by uploads/batch grading and the richer review lifecycle.
