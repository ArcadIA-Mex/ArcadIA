CREATE TABLE public.chat_conversations (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  school_id text NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  metadata_json text NOT NULL,
  messages_json text NOT NULL,
  updated_at bigint NOT NULL
);
CREATE INDEX chat_conversations_owner ON public.chat_conversations(user_id, school_id, updated_at);
