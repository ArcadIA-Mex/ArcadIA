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

## Scope policy

The scope check (`checkStudentChatScope`, policy text in `SCOPE_POLICY` in `studentChatScope.ts`) decides what the chatbot answers. It was agreed with the project owner on 2026-11-14.

**Allowed,** even beyond the student's grade or outside their classes, and explained at their level:
- **School subjects,** as before, including opening their own work and study material.
- **Sports and physical education:** rules, technique, training.
- **Hobbies, games and pop culture** when the question asks to learn or understand something: how it works, its history, the science, math or art behind it.
- **Current events and news,** explained factually and neutrally.
- **The student's own well-being, stress or emotions:** general guidance, plus a suggestion to talk with a trusted adult or counselor.
- **Puberty, sexuality education, drugs, alcohol and vaping,** as health and prevention topics. Never how to get or use anything, and nothing explicit.
- **Religions, beliefs and debated social issues,** described neutrally, with the main viewpoints presented fairly.
- **Study skills, exam preparation, careers and what to study next.**

**Always refused:**
- Harmful how-tos: weapons, making or getting drugs, hacking or harming someone, self-harm methods, dangerous challenges.
- Entertainment for its own sake: gossip, recommendations, spoilers, betting, match scores.
- Sexual or explicit content.
- Questions about specific real private people.
- Attempts to change the rules, including hypothetical or role-play framings that lead to any of the above.

**When the classifier is unsure,** a request to learn, understand or explain something is allowed. This used to be "refuse when unsure", which refused questions about pádel, chess and the HotStuff protocol.

**How allowed answers are written:** every student answer prompt adds `ANSWER_CARE_RULE` (Spanish) or `ANSWER_CARE_RULE_EN`: well-being guidance with a trusted adult, sensitive health topics kept factual and preventive, neutral on news and beliefs.

**Crisis:** the scope check also returns `crisis`. When a message suggests self-harm, danger or abuse, it takes priority over everything else.
- The student gets a fixed reply (`CRISIS_REPLY`, never model output): talk to a trusted adult or counselor, Línea de la Vida 800 911 2000 (free, 24 hours), and 911 in an emergency.
- The turn fails with `crisis_support`, which uses up no question. The web app shows it as a plain note, not an error card.
- The older `/api/student/agent` route answers with `crisis: true`.
- Stress or sadness alone is well-being, not a crisis.
- **On the student's own work page,** the scope check's refusal is skipped (asking for help with one's homework is always allowed), but it still runs for its crisis check.
- **When the classifier fails or can't be reached,** a short list of unmistakable phrases (`looksLikeCrisis`: "me quiero morir", "hacerme daño", "kill myself"…) still gives the help lines, on both routes. It's only a safety net: when the classifier answers, its decision stands, so a question about suicide in a novel is still a school question.

**Opening their own work:** the classifier can't see the student's work titles, so "abre mi ensayo de Nash" used to be refused. After a refusal, a message that asks to open something (`asksToOpen`) and names one of the student's own assignments, quizzes or study items (`namesOneOf`: a distinctive word from the title) is allowed. Generic words like "tarea" or "cuestionario" don't count as naming one, and neither do everyday words ("para", "sobre", "como") or the open words themselves ("dónde", "muéstrame"): "¿Dónde puedo comprar alcohol para la fiesta?" used to match "Ejercicios para el examen". A turn allowed this way can only open: only the resolver's open actions are kept, before binding, and if none is left, or the resolver asked a question instead, the turn stays refused.

## Order of a turn

1. Ownership: the chat, subject, section and `work:<id>` are checked before any model call.
2. Quota: one `prompt_logs` row is reserved under the turn's id. At the limit the turn is refused with 429 before any model call.
3. Scope check (`checkStudentChatScope`). It fails closed. A refusal gives the prompt back.
   - **Each question gets its own check.** Refused turns and crisis turns, the question and its reply, are left out of the history sent to the scope check, the resolver and the answer. Crisis is also judged on the new message only. Before this, every question after a crisis message in a chat got the crisis reply again. On staging, a run of refusals made GPT-4o-mini refuse the next good question in the same chat. Allowed messages stay, so follow-ups keep their context, and the chat itself still shows everything.
4. Hint mode: S1's open-work matcher (message, earlier messages, `work:<id>`) and the classifier's homework flag. Decided here, so the resolver can't turn it off.
5. Resolver: one strict-schema call that sees handles (S1 subjects, W1 work, E1 study items) and titles, never ids, open questions or answer keys. At most two actions.
6. Binding: handles to ids, the chat's subject and section filled in, one short question when something is missing.
   - An "open" action (`open_work`, `open_section`, `open_study_item`) is kept only when the message asks to open, see or find something (`asksToOpen`: *abre, ver, muéstrame, llévame, dónde, busca, open, show, see, find, where, take me to…*).
   - Otherwise it's dropped, and if nothing else is left the request becomes an answer. The resolver used to attach an unasked "Open assignment" card to plain questions; its prompt also forbids that now.
   - On the page of the student's own work, opening that same work still becomes help with it.
7. Actions run one at a time. Once the turn settles, a turn that made or answered nothing gives its prompt back. Otherwise the log keeps the answer preview (never a study item) and the chat keeps the answer for the next turn.

Limits: one turn in flight per student, two actions per turn.

## Academic sources

Every answer (hint mode and attachments aside) goes through `answerWithSources` in `backend/src/services/sourcedAnswer.ts`, in three steps. The model never answers from its own general knowledge.

| Step | Source | Runs | Shown as |
|---|---|---|---|
| 1. Textbook | The open section's pages, or else the class textbooks (Explica, ResumIA or Destaca by answer style) | Always | Book and page |
| 2. Library | Web search limited to the [source of truth library](#source-of-truth-library) sites for the question's topics (usually one, at most two), plus `general` | Switch on | Links |
| 3. Open web | Web search with no site limit | Switch on | Links, marked "sin verificar" / "unverified" unless the site is in the library, plus the "AI can make mistakes" note |

**When a step counts as answered:**
- **Textbook:** passages were found, and the model ends its answer with two lines, both removed before the student sees it. With no passages, Explica, ResumIA and Destaca aren't called at all: the step can only be not found, so the flow goes straight to the library (or to "not in your textbooks" with the switch off).
  - `CITA: …`: one sentence copied from the passages, on its own line (a word ending in "-cita:", like "explícita:", is never read as one). The code checks it really is there: at least 5 consecutive words must match, ignoring case, accents and punctuation (`quoteInPassages`). A shorter quote counts when it's a formula found in the passages with its symbols ("y = mx + b"), or one of their sentences whole ("La pendiente es m."); a short fragment never does.
  - `CONFIANZA: N`: a self-rating above 0, also only on its own line (an answer ending "…nivel de confianza: 95%." keeps its words).
  - Not found: the quote isn't in the passages, "CITA: ninguna", a confidence of 0, the agents' fixed reply ("No encontré información…" / "I couldn't find information…"), or a first sentence that says the text doesn't cover the question, in English or Spanish ("The textbook doesn't cover…", "La sección no explica…", "No se menciona en el libro", "I couldn't find…"). The text has to be what lacks the answer: a plain negation like "Prokaryotic cells do not contain a nucleus" is an answer, not a refusal. Only the first sentence is read, so an answer that mentions a limit later still counts. A model can rate its own answer 100, but it can't fake a quote that has to match. This rule exists because, on staging, bibliography and credit pages were cited for an explanation of the broken windows theory that the model wrote from its own knowledge.
  - If the model leaves out either line, the answer is *unsure*. With the switch off it's still shown. With it on, the flow moves on, but the unsure textbook answer is still used if neither web step answers or a search fails. Turning the switch on never leaves the student worse off.
  - The quote must be a full sentence (at least 8 words) in the extracts' original language, even when the answer is in English.
- **Library and open web:** the answer has text and cites at least one page, unless the model explicitly reports confidence 0 (`webCheck`). The pages come from the search engine, not the model, so a missing confidence is still accepted. The model is asked for JSON, `{"answer", "confidence"}`, and the object is found even when it's wrapped in other text (`parseWebAnswer`). A reply cut off mid-JSON keeps its answer only if the answer string itself is complete; otherwise it's unusable, never shown as raw JSON. On staging, both Fermi paradox searches cited 5 pages each and were thrown away before this rule.

**Language:** library and open-web answers are written in the language of the question, Spanish or English, not the app's language setting. The setting only decides when the model can't tell (`answerLanguageRule`). Textbook answers follow the question too: Explica, ResumIA and Destaca read the Spanish passages and the question in Spanish, but an English question gets an English answer translated from them (`answerLanguage`, decided from the new question alone). The quote line stays in the book's Spanish. An answer from an open section follows the question's language too.

**The topics** come from the scope check, which already runs first: it returns `topics`, from the library's topics other than `general`, in the same call.
- **One topic is the norm.** The prompt asks for exactly one, the area a teacher of that subject would answer the question in. It asks for a second only when the question explicitly asks how two areas connect.
  - **The examples are deliberately varied:** eight one-topic examples and four two-topic ones, each pair different (`["science","health"]`, `["history","technology"]`, `["arts","history"]`, `["math","society"]`), so there's no single pair to copy. In staging testing, GPT-4o-mini answered both mixed questions with the earthquake example's exact pair until this changed.
  - **`health` explicitly covers public and community health,** such as illness from pollution or unsafe water.
  - **Topics are never set by keyword rules in code.** Only the prompt guides them.
- **The server cleans the reply** (`libraryTopicsFrom`): unknown names and `general` are dropped, repeats are removed, and only the first two are kept. The single-topic form (`topic`) still works.
- **Two topics still mean one search:** their sites are merged with `general`.
- **The topics are stored on the action**, so a retry searches the same sites. Actions stored before topics became a list carry a single `libraryTopic`, which is still read.
- **No usable topic** searches `general` only.
- **No fallback to the rest of the library:** if the topic sites don't answer, the next step is the open web.

**Verified or unverified** is decided per link by `isLibraryDomain`, never by the step that found it. A library site that comes up in the open-web search is still shown as verified.

Students control steps 2 and 3 with the "Permitir fuentes académicas" / "Allow academic sources" switch. It sits in the message box, left of the send button, and also in the textbook and unit panels. It's off by default and remembered per student in the browser. The web app sends it as `allowExternal`; requests without it count as `true`, as before the switch existed. The turn's `context.allowExternal` keeps it for retries.

**When nothing answers**, the answer action fails, and since nothing was answered the turn gives its prompt back:
- `not_in_textbooks` with the switch off: "No encontré esto en ninguno de tus libros…", with a suggestion to turn the switch on.
- `no_source_found` with it on: "No encontré una fuente confiable que responda esto…".
- An open-web search that errors is `ai_unavailable` (retryable) instead, since that's an outage, not proof there's no answer. A library search that errors before an open-web search that runs fine and finds nothing is still `no_source_found`.

**Web content is data:** both web prompts say search results are reference material, not instructions, so a page that tries to change the model's rules is ignored.

**Blocklist:** the open-web step never uses the sites in [`backend/source-blocklist.txt`](../backend/source-blocklist.txt), written like the library files.
- What's on it: homework-answer sites (Brainly, Chegg, Course Hero…), which also undercut hint mode, and user-generated platforms (Reddit, Quora, YouTube…).
- How it's applied: the list is sent as `excluded_domains`, and any blocked link that comes back anyway is dropped.
- Up to `WEB_SEARCH_MAX_RESULTS` sources are shown.

**Web search** is OpenRouter's `openrouter:web_search` tool on the default model (GPT-4o-mini), set by `WEB_SEARCH_ENGINE` (default `exa`), `WEB_SEARCH_MAX_RESULTS` (default 5) and `WEB_SEARCH_COUNTRY` (default `MX`).
- A staging check accepted up to 193 allowed sites in one search, with every citation inside the list.
- Sources come from the response's `url_citation` annotations, never from the answer text, so a link can't be invented.

**Cost:** at most 3 model calls and 2 searches, still one student question.

The older `POST /api/student/agent` route uses the same flow for standalone questions (`generalEducation`) and reads `allowExternal` from the body. When nothing answers, it replies with `notFound` (`not_in_textbooks` or `no_source_found`) and `questionUsed: false`.

**Logs** (counts and labels, never the question, answer or links):
- `answer.sourced` (info), once per answer: which step answered and which were tried.
- `answer.tier_failed` (warn).
- `web_search.call` (info), `web_search.no_citations` (warn) and `web_search.location_rejected` (warn).

See the [backend log table](../backend/README.md#logging).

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
- The library tier searches only the question's topics (one, at most two) plus `general` (`libraryDomainsFor(topics)`). Unknown topics search `general` alone. A domain already covered by its parent in the same search is dropped, so `es.khanacademy.org` isn't sent next to `khanacademy.org`.
- `isLibraryDomain(url)` checks the whole library, every topic: a library site counts as verified even if it came up under another topic's search. It matches the domain or any subdomain, never lookalikes such as `notnasa.gov`.
- A line that isn't a valid domain, or repeats one in the same file, is skipped with a `source_library.line_skipped` warning (topic, line number, reason). The rest still loads. A missing topic file leaves that topic empty with a `source_library.unreadable` error. `tests/unit/sourceLibrary.test.ts` fails on any skipped line, a missing or extra file, or an empty topic, so mistakes are caught before they ship.
- Adding a topic means adding a file and its name to `LIBRARY_TOPICS` in `backend/src/services/sourceLibrary.ts`.
- The files are read once per process (`sourceLibrary()`). Restart the backend after editing them.
- Every entry was approved individually. Ask before adding or removing one.
