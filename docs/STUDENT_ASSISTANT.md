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

## Source of truth library

The websites the chatbot may cite as verified sources live in [`backend/source-library/`](../backend/source-library/), one file per topic:

| File | Topic |
|---|---|
| `general.txt` | Broad references and K-12 portals. **Searched with every topic** |
| `math.txt` | Math |
| `science.txt` | Biology, chemistry, physics, earth science, space, environment |
| `health.txt` | The body, nutrition, medicine, physical education, socioemotional well-being |
| `history.txt` | Mexican and world history, archaeology |
| `society.txt` | Civics, human rights, geography, economics, data |
| `spanish.txt` | Spanish language and literature |
| `english.txt` | English as a foreign language, English literature |
| `technology.txt` | Programming, the web, digital citizenship, design, engineering |
| `arts.txt` | Visual arts, music, dance, theater, art history |
| `humanities.txt` | Philosophy, logic, ethics, classics |

Each file is written like a `.gitignore`:

```
# Comments start with #, also after an entry. Blank lines are ignored.
sep.gob.mx        # also covers conaliteg.sep.gob.mx and every other subdomain
rae.es
```

- One bare domain per line: no `https://` and no paths. A domain covers all its subdomains. To allow only part of a site, list the subdomain (`docs.arduino.cc`, not `arduino.cc`, keeps its forum out).
- A domain can be listed under several topics, such as `unam.mx` or `khanacademy.org`.
- The library tier searches only the question's topic plus `general` (`libraryDomainsFor(topic)`). An unknown topic searches `general` alone. A domain already covered by its parent in the same search is dropped, so `es.khanacademy.org` isn't sent next to `khanacademy.org`.
- `isLibraryDomain(url)` checks the whole library, every topic: a library site counts as verified even if it came up under another topic's search. It matches the domain or any subdomain, never lookalikes such as `notnasa.gov`.
- A line that isn't a valid domain, or repeats one in the same file, is skipped with a `source_library.line_skipped` warning (topic, line number, reason). The rest still loads. A missing topic file leaves that topic empty with a `source_library.unreadable` error. `tests/unit/sourceLibrary.test.ts` fails on any skipped line, a missing or extra file, or an empty topic, so mistakes are caught before they ship.
- Adding a topic means adding a file and its name to `LIBRARY_TOPICS` in `backend/src/services/sourceLibrary.ts`.
- The files are read once per process (`sourceLibrary()`). Restart the backend after editing them.
- Every entry was approved individually. Ask before adding or removing one.
