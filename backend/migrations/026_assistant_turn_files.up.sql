-- Files a teacher attached to an assistant turn, so a retried turn keeps the same sources.
ALTER TABLE public.assistant_turns ADD COLUMN file_ids_json text;
