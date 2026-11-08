# shared

Plain TypeScript used by both `backend/` and `web/`. It has no dependencies and no runtime types (no Bun, Node or DOM), so it runs anywhere.

- `grading/rubricContract.ts`: the `RubricPlan` shape and its validator
- `grading/gradingState.ts`: grading statuses and the eligibility rules for release, retry and regrade
- `grading/api.ts`: grading and mass grading response types
- `assessments/quizQuestions.ts`: multiple choice quiz questions and the validator quiz publishing uses
- `assessments/questionTypes.ts`: assignment question types and the check for generated questions
- `lessons/lessonPlanContract.ts`: the lesson plan shape (inicio, desarrollo and cierre with their sources), its validator and the minute split
- `files/contract.ts`: private chat file shapes, limits and error codes
- `assistant/studentContract.ts`: the student assistant's intents, resolver output parser, turn shapes and resource links
- `study/studyContract.ts`: Mi estudio items (practice quizzes, flashcards, study plans), their validators, attempt scoring and study plan links

Import it as `@shared/...` from either app. The alias is set in `backend/tsconfig.json`, `web/tsconfig.json`, `web/rsbuild.config.ts` and `web/vitest.config.ts`. Web lint blocks imports from `backend/`, so anything both sides need goes here.

`cd backend && bun run typecheck` also checks this folder on its own.
