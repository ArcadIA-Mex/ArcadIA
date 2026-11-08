# Student assistant

The student side of the assistant. It runs on the same turn engine as the teacher assistant (`backend/src/services/assistant/turnCore.ts`), with its own context, resolver, binding and executors.

## Endpoints

All under `/api/student`, students only (a teacher gets 403):

| Endpoint | What it does |
|---|---|
| `POST /assistant` `{clientMessageId, chatId, message, subject?, sectionId?, contextKey?, language}` | Runs a turn. 200 when it finished within the inline budget, 202 otherwise |
| `GET /assistant/turns?chatId=`, `GET /assistant/turns/:id` | Poll, or rebuild the cards after a reload |
| `POST /assistant/turns/:id/retry` | Retry under the same ids. A refusal is final |

Every response carries `quota: { used, limit }` for "X de Y consultas hoy".

## What a student can ask for

| Intent | What happens | Monitor agent |
|---|---|---|
| `answer` | Explains, summarizes or lists key ideas (`style`). Hints only for open work | explica, resumia or destaca |
| `open_work`, `open_section`, `open_study_item` | Links to their own quiz or assignment, a textbook section, or a study item | busca |
| `create_practice_quiz`, `create_flashcards`, `create_study_plan` | Makes a Mi estudio item through `services/studyItems.ts`, keyed by the action id | planifica |
| `edit_study_item` | Adds questions or cards, or makes the item again | planifica |

Teacher intents such as `create_quiz` are outside the student contract: the resolver output is rejected and the turn fails.

## Order of a turn

1. Ownership: the chat, subject, section and `work:<id>` are checked before any model call.
2. Quota: one `prompt_logs` row is reserved under the turn's id. At the limit the turn is refused with 429 before any model call.
3. Scope check (`checkStudentChatScope`). It fails closed. A refusal gives the prompt back.
4. Hint mode: S1's open-work matcher (message, earlier messages, `work:<id>`) and the classifier's homework flag. Decided here, so the resolver can't turn it off.
5. Resolver: one strict-schema call that sees handles (S1 subjects, W1 work, E1 study items) and titles, never ids, open questions or answer keys. At most two actions.
6. Binding: handles to ids, the chat's subject and section filled in, one short question when something is missing.
7. Actions run one at a time. Once the turn settles, a turn that made or answered nothing gives its prompt back. Otherwise the log keeps the answer preview (never a study item) and the chat keeps the answer for the next turn.

Limits: one turn in flight per student, two actions per turn.
