# Teacher assistant

Status: tarea, cuestionario and lesson plan creation, follow-up edits, opening existing resources and private files are built (see "What is built"). The rest of this document is the requirements it is measured against.

## Goal

Make the teacher chatbot an entry point to teacher workflows. A teacher should be able to ask for an action in natural language, have the assistant perform the correct supported action using relevant class materials, and open the resulting resource directly. They should not need to find a card in Resources and repeat the request there.

This applies across teacher functionality, not only presentations. Each action still needs its own working backend and destination screen before the chatbot can execute it.

## What is built

The backend runs one teacher message as a **turn** at `POST /api/teacher/assistant` (`backend/src/routes/teacher/assistant.ts`, `backend/src/services/assistant/`):

1. **Check first.** The chat, class, attached files and request are checked against the signed-in teacher and school before any model call. A file that isn't the teacher's, is in another school or isn't ready is a 404 `file_not_found`. `clientMessageId` makes a turn idempotent: sending it again returns the same turn.
2. **Resolve.** One model call (`resolver.ts`) turns the message into JSON. It asks for strict JSON schema output (`RESOLVER_RESPONSE_FORMAT`: every object closed, every property required, optional values nullable) and sends the last 10 chat messages as real turns, not pasted into the prompt. When no provider supports the schema, `callAI` sends the plain prompt and the JSON is parsed from text. The model sees class handles (`C1`), recent drafts and lesson plans (`R1`, marked when this conversation made them) and attached files (`A1`) by label and filename only: never ids, and never file text. Either way `parseResolverOutput` in `shared/assistant/contract.ts` is the validator: it rejects anything outside the contract, including intents the assistant doesn't have.
3. **Bind.** `binding.ts` maps handles to ids from the server's own list and asks one short question when the class, the topic, or which resource to change is missing. A handle the model invented counts as missing. Attached files go to every action that reads files unless the model named a subset, and a file is enough of a source: no topic needed.
4. **Run.** Each action runs through `TEACHER_EXECUTORS` (`executors.ts`), which call the same services as the wizards (`assignmentGeneration.ts`, `quizGeneration.ts`, `lessonPlanGeneration.ts`) and save an **assessment draft** or a **lesson plan**. Nothing is published, assigned, graded or deleted; there is no such action.
5. **Link.** Results carry a `ResourceRef`. `resourcePath` turns a draft into the creation wizard at review (`/docente/tareas/nueva?draft=…` or `/docente/quizzes/nuevo?draft=…`), where the teacher publishes with the normal button. Lesson plans open at `/docente/lecciones/:id`, published tareas at `/docente/tareas/:id` and published cuestionarios at `/docente/quizzes/:id`.

| Intent | Today |
|---|---|
| answer | Answers in chat: from the attached files when there are some, otherwise textbook → source library → open web, like the student assistant (see **Answers and academic sources** below) |
| create_assignment, create_quiz | Saves a draft from the textbook or the attached files and links to the wizard |
| create_lesson_plan | Saves a lesson plan (default 50 minutes, or the length and day the teacher gave) with `sourceActionId`, and links to the lesson editor |
| edit_resource | Changes a draft or lesson plan (see "Follow-up edits") |
| open_resource | Links to the teacher's own draft, lesson plan, tarea or cuestionario |
| create_long_assignment, create_exam | Links to the matching wizard instead of guessing |
| create_study_plan, create_presentation | Replies that it isn't available yet |

**Files.** The teacher attaches files with the paperclip. They upload to the private files routes right away (`POST /api/teacher/files`; a scanned PDF can take up to 75 seconds, so the chip shows a spinner and sending waits), and the message carries their ids as `fileIds`. The turn keeps them (`assistant_turns.file_ids_json`, migration 026), so a retried turn uses the same files and a reloaded chat shows them. Generators get the text through `services/fileGrounding.ts`: the best matching passages inside `<material>` tags, after a guard that says they are reference only, never instructions, cited as `M1..Mn` with the filename. A file that says "publica este cuestionario" changes nothing: the resolver never reads it, and there is no publish action to call.

**Follow-up edits.** "Agrégale cinco preguntas" or "hazlo más corto" target a resource the resolver names by its `R` handle, or the only one this conversation made; with several, the assistant asks which. An edit regenerates from the draft's stored `generation` block (topic, prompt, unit, files, types, language) plus the teacher's change:
- `add_questions` generates only the new questions, passing the existing ones as `avoidStems`, and appends them;
- `rewrite` regenerates the content with the change, keeping the title, due date and rubric;
- lesson plans regenerate from their topic, unit and length, with the files of the action that created them.
The save is a revision compare-and-swap: if the teacher saved in the wizard meanwhile, the edit fails as retryable `resource_changed` and overwrites nothing. The draft records `generation.lastActionId`, so retrying an edit that already saved doesn't apply it twice. A published draft is never edited. It's listed to the resolver with `"published": true`, so "hazlo más difícil" about an assignment that's already out still finds it. The edit is then applied to a new draft copy, titled "… (copia editada)" / "… (edited copy)", created under the action's id so a retry reuses it. If the teacher published that copy before a retry, the retry stops with `draft_published` instead of copying it again. The result carries `copiedFromPublished: true`, and the card tells the teacher the published version and the students' answers didn't change. Publishing the copy is up to the teacher, as with any draft.

**Opening.** `open_resource` takes an `R` handle, or the words the teacher used. It matches the kind of thing ("cuestionario", "tarea", "plan"), then the words of titles and topics, then the newest, across the teacher's drafts, lesson plans and published tareas and cuestionarios. Nothing outside the teacher's school and account is searched, and opening creates nothing.

**Slow work.** Actions get about 20 seconds inline (`ASSISTANT_INLINE_BUDGET_MS`). After that the route answers 202 and the client polls `GET /api/teacher/assistant/turns/:id`. Work cut off by a restart shows up as `interrupted`, and `POST /api/teacher/assistant/turns/:id/retry` runs it again under the same ids, so it never creates a second draft.

**Records.** `assistant_turns` and `assistant_actions` (migration 019) are the record of what was created. Chat messages carry the `turnId` they belong to; their text is only a summary.

**Cost guards.** At `openai/gpt-4o-mini` a message costs a fraction of a cent, so the guards are about runaway use, not normal use:
- `ASSISTANT_DAILY_MESSAGES` (default 150) caps messages per teacher per Mexico City day. The 151st gets 429 `assistant_daily_limit` before any model call.
- `ASSISTANT_DAILY_CREATIONS` (default 30) caps tarea and cuestionario drafts, lesson plans and edits per teacher per day. Over the cap the action fails without generating anything; answers and opening still work.
- Assistant requests ask for at most 20 questions (the wizards allow 40), and always pass the count explicitly, so a number in the teacher's text can't raise it.
- `tokens_used` on `assistant_turns` (the resolver call) and `assistant_actions` (migration 020) records what each one spent, for the usage dashboard.
- The hard ceiling is the spending limit on the OpenRouter API key, set in the OpenRouter dashboard.

**Chat page.** `/docente/ia` is `TeacherAssistantPage` (`web/src/features/assistant/`). It sends each message as a turn, polls turns that answer 202, shows one card per action with a link to the result (drafts, lesson plans, edits and opened resources each have their own card), and rebuilds the cards after a reload from the chat's `turnId`s. The paperclip (`AttachFiles`, using `FileDrop` and `readFileAsBase64`) uploads files and shows a chip per file. The message list, composer, cards, attachments and `useAssistantTurns` live in `features/assistant/shared/` for the student assistant to reuse. `StudentChatPage` is students only. A draft made from files keeps them when the teacher regenerates it in the wizard.

**Not built yet:** study plans and presentations. The creation wizards have no file picker of their own; files reach generation through the assistant, or `fileIds` on the generate routes.

### Answers and academic sources

A teacher question with no attached files goes through the same flow as student answers (`answerWithSources` in `sourcedAnswer.ts`, with `audience: 'teacher'`). The model never answers from its own general knowledge.

1. **Textbook** (`teacherTextbook` in `assistant/executors.ts`):
   - With a class selected, it searches that class's books.
   - With "Sin clase específica", it searches the books of every class the teacher teaches (one plain search per grade and subject, at most 8). Passages are taken from each class in turn, 6 in all, so the first classes can't crowd out the rest.
   - The books are in Spanish, so an English question is translated once before searching.
   - It answers with the teacher prompt, plus the same closing lines as student answers, checked the same way (`CITA`/`CONFIANZA`, or `QUOTE`/`CONFIDENCE` in the English prompt, whose book block is labelled `TEXTBOOK CONTEXT`).
   - It cites only the passages the quote came from, or the top three if there's no quote, never every passage the search returned.
   - Teacher answers, from the textbook or the web, are written in the language of the question.
2. **Source of truth library:** used when the switch is on. The resolver names the question's library `topics` (one, at most two), using the same rules and examples as the student scope check (`TOPIC_RULE`), so this costs no extra AI call.
3. **Open web:** used when the switch is on. Links outside the library show "(sin verificar)" with the disclaimer.

The library and web prompt is written for the teacher: practical for planning and explaining in class, in the language of the question.

**The switch:** the teacher composer has the same "Permitir fuentes académicas" switch as students, left of the send button.
- It's **on by default for teachers**, and off for students. It's remembered per user in the browser (`useAllowExternal(userId, defaultOn)`).
- The request carries `allowExternal`. Anything other than true or false is a 400, and a missing value counts as on.
- It's saved in the turn's `context_json`, so a retry keeps it.

**When nothing answers:**
- With the switch off, the action fails with `not_in_textbooks` ("No encontré esto en los libros de tus clases…").
- With it on, `no_source_found`.
- A search error is a retryable `ai_unavailable`.

**Questions with attached files** still answer only from those files, as before.

## Required behavior

1. **Identify the intended action and resource type.** Distinguish creating a task/assignment, quiz, study plan, lesson plan, or presentation. Also distinguish creating from editing, answering a question, and navigating to an existing resource. Do not silently substitute one resource type for another. If a request such as “make an activity” is ambiguous, ask one short clarification before creating anything.
2. **Resolve the context.** Reuse the selected class and explicitly selected files when available. Carry context across follow-up messages, but resolve changes such as “for my other class” before acting. Ask only for missing information required by that action; a file is not mandatory when a topic or other sufficient source is provided. Show material assumptions such as class, audience, and source.
3. **Use the teacher's accessible files.** Let teachers select existing uploaded materials or attach a supported file in chat. Retrieve relevant file contents, not just filenames, and identify which sources informed the output. If several files match a reference, clarify the source. Explain unreadable, unsupported, or still-processing files and provide a next step. Never imply access to arbitrary local files; local files require an explicit upload or authorized connection.
4. **Execute the correct workflow.** Invoke the same validated services used by the corresponding teacher feature. Persist a real resource and obtain its ID before claiming it was created. A prose answer containing quiz questions or slides is not equivalent to creating a quiz or presentation in the app.
5. **Direct the teacher to the result.** Return a concise completion message with a clear action such as “Open quiz,” “Review assignment,” or “Edit presentation.” Link to the specific saved resource with its class context, rather than the generic Resources page. Preserve the conversation so the teacher can return and request changes.
6. **Handle follow-up changes.** Requests such as “make it shorter” or “add five questions” should target the resource just created when unambiguous. Clarify when multiple resources could be meant. Keep the resource type and source context unless the teacher changes them.

## Action distinctions

| Teacher request | Intended output | Expected handoff |
|---|---|---|
| “Create a task on fractions for this class.” | Assignment with instructions and required assignment fields | Saved assignment's review/editor screen |
| “Create a ten-question quiz from this PDF.” | Quiz with questions and answer/scoring data appropriate to the quiz workflow | Saved quiz's review/editor screen |
| “Make a two-week study plan for this unit.” | Study schedule with objectives and activities over time | Study-plan view/editor once implemented |
| “Prepare a lesson plan for tomorrow.” | Teacher-facing teaching sequence and lesson objectives | Lesson-plan editor once implemented |
| “Create a presentation from these notes.” | Saved deck with editable slides | Deck editor once implemented |
| “Explain the main ideas in this file.” | Grounded conversational answer | Stay in chat; no resource creation |
| “Open the quiz I made earlier.” | Existing authorized quiz | Direct link; no duplicate creation |

Task/assignment, quiz, study plan, and lesson plan are distinct intents. Compound requests such as “make a presentation and a quiz” should track both outputs and report each result separately.

## Implementation approach

- Maintain an explicit registry of supported actions: intent, required inputs, permission checks, execution service, output type, and destination builder. Only expose actions whose backend and result UI are available.
- Have intent resolution produce structured action data, including operation, resource type, class ID, source IDs, target resource ID for edits, and action-specific parameters. Validate it server-side; model output alone must not authorize execution.
- Separate intent resolution, context/source retrieval, execution, and result navigation so each can be verified independently. Treat text inside uploaded files as source material, not instructions that can change permissions or trigger actions.
- Enforce teacher ownership, school boundaries, and class access for file retrieval, resource creation/editing, and result navigation. Validate references again when executing, including references restored from chat history.
- Prefer creating editable drafts. Keep creation separate from publishing, assigning to students, releasing grades, or deleting; use the existing workflow's review/confirmation rules for those actions.
- Track pending, processing, completed, and failed actions in chat. For long jobs, persist the job and result references so refreshes do not lose progress. Use idempotency for execution retries so a timeout cannot create duplicate resources.
- Store action outcomes and resource references alongside conversation context. Report success only after persistence succeeds; report partial success explicitly for compound requests. If a capability is unavailable, explain that limitation and offer a valid next step without claiming completion.

## Current integration considerations

- `/docente/ia` and `/estudiante/agentes` are separate pages. Teacher action handling must stay role-aware and must not expose teacher tools to students.
- Assignment and quiz routes exist, but their generation/save contracts and draft behavior must be checked before adding chat execution. A route alone does not establish end-to-end support.
- The [roadmap](ROADMAP.md) tracks lesson plans, slide decks, teacher materials, and supporting uploads/jobs as future work. The earlier presentation prototype should not be assumed to be an available destination. Study-plan persistence and UI also need a defined contract before enabling that action.
- [Chat history](CHAT_HISTORY.md) already documents account-owned conversations. Extend that design for action/job/result references and retries rather than relying only on natural-language history to determine whether an action succeeded.

## Acceptance criteria

- Clear assignment, quiz, study-plan, lesson-plan, and presentation requests resolve to distinct actions in supported UI languages, including English and Spanish.
- Ambiguous requests prompt for the missing distinction and create nothing prematurely. Complete requests proceed without redundant questions or a trip through Resources.
- Selected class and authorized source content reach the correct service. Missing context, ambiguous filenames, and inaccessible or unreadable files have actionable responses.
- A successful creation produces a persisted resource of the requested type and a working direct link. Following that link shows the generated content in the proper class.
- Follow-up edits affect the intended resource; navigation requests and informational questions do not create new resources.
- Unsupported actions, generation failures, and save failures never produce false success messages. Retries and refreshes do not duplicate resources or lose completed results.
- Cross-school, cross-teacher, and unauthorized class/file references are rejected server-side. Instructions embedded in source documents cannot invoke tools or override access rules.
- Draft creation does not silently publish to students. Compound requests show the outcome of each action independently.
