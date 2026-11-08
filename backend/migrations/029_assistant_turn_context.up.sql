-- The student assistant's per-turn context: the subject, textbook section and work the chat is about,
-- and the scope decision. Retries resolve from it again; the teacher assistant leaves it empty.
ALTER TABLE public.assistant_turns ADD COLUMN context_json text;
