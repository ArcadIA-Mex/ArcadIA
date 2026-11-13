# Student assistant

The student side of the assistant. It runs on the same turn engine as the teacher assistant (`backend/src/services/assistant/turnCore.ts`), with its own context, resolver, binding and executors.

## Endpoints

All under `/api/student`, students only (a teacher gets 403):

| Endpoint | What it does |
|---|---|
| `POST /assistant` `{clientMessageId, chatId, message, subject?, sectionId?, contextKey?, language, allowExternal?}` | Runs a turn. 200 when it finished within the inline budget, 202 otherwise |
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

## Academic sources

A general school question that isn't about a textbook (the scope check's `generalEducation`) is answered from the AI's own general knowledge (`answerGeneralEducation`), still without internet access. Its only source is a label, "Conocimiento general de la IA (no viene de tus libros)" / "AI general knowledge (not from your textbooks)", marked `externa: true`. The chat shows it with a note that the answer isn't 100% verifiable and AI can make mistakes. It never names an invented book, page or link.

Students control this with the "Permitir fuentes académicas" / "Allow academic sources" switch. It sits in the message box, left of the send button, and also in the textbook and unit panels. It's off by default and remembered per student in the browser. The web app sends it as `allowExternal`; requests without it count as `true`, as before the switch existed. The turn's `context.allowExternal` keeps it for retries.

With `allowExternal: false`:

- A general question in one of the student's subjects (the chat's subject, or their only class) is answered from that subject's textbooks, as a material question would be.
- With no subject to look in, the answer action fails with `external_sources_off` and tells the student to turn the switch on. Nothing was answered, so the turn gives its prompt back.

Logs (ids and counts only, never the question): `[student] answered from AI general knowledge` (agent, grade) and `[student-assistant] academic sources blocked` (action id, grade), both with `console.info`.
