ALTER TABLE public.chat_conversations ADD COLUMN context_key text;
UPDATE public.chat_conversations
SET context_key = metadata_json::jsonb ->> 'contextKey'
WHERE metadata_json::jsonb ? 'contextKey';
CREATE INDEX chat_conversations_context
  ON public.chat_conversations (user_id, school_id, context_key, updated_at);
