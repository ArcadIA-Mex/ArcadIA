# Account chat history

Student and teacher chat clients send a stable `chatId` with agent requests. The
server verifies ownership before invoking AI, restores the last six messages as
context, and saves the complete question, answer, and citations before responding.
Refusals are saved without consuming student quota. Failed requests do not append
an exchange. Existing clients that omit `chatId` retain their previous behavior.

`GET /api/chats?offset=0` requires an active student or teacher session and returns at most 25 conversation summaries, without message bodies. Pass the returned `nextOffset` to fetch the next page. `GET /api/chats/:id` loads a selected conversation's messages; `GET /api/chats/context?key=...` locates a book or section conversation by its stable context key. All endpoints return only records owned by the active account in its school. Textbook
section chats use the same records and appear in the main chat history. Conversations
persist across refreshes, sign-ins, and devices. New chat starts a separate record;
it does not remove older conversations.

SQLite initializes the new `chat_conversations` table at startup. PostgreSQL
requires migrations `009_chat_history` and `010_chat_context_index` (`bun run db:migrate` from `backend/`) before
the new backend starts. Deploy the backend and migration before the web client.
SQLite-to-PostgreSQL imports now include chat history; snapshots must use the updated
SQLite schema to satisfy the importer's exact schema checks.

Existing `prompt_logs` contain truncated previews, not full exchanges, so they
remain recent-question entries and cannot reconstruct previously lost chats.
Each conversation retains its latest 100 messages; older turns are removed as new turns arrive. This bounds detail responses and message rewrites. AI answers and save operations share the request: if the browser leaves during
processing, a completed server request still saves the exchange. A failed request
can be retried; there is currently no per-message idempotency key for retries after
an ambiguous network failure. Simultaneous requests append atomically but may have
been generated using the same previous context.

## Teacher assistant

Teacher assistant conversations use the same table with `agent: 'asistente'`. Each saved message has the `turnId` of the assistant turn it belongs to. The assistant does have a per-message idempotency key: `clientMessageId`, unique per user in `assistant_turns`, so a retried send returns the original turn instead of running again. What a turn created lives in `assistant_actions`, not in the message text. See [TEACHER_ASSISTANT.md](TEACHER_ASSISTANT.md).
