-- Assistant turns and the actions each one runs. The actions table is the record of what
-- was created, so a refresh or retry never depends on the chat text.
CREATE TABLE public.assistant_turns (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  school_id text NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('docente', 'estudiante')),
  chat_id text NOT NULL,
  client_message_id text NOT NULL,
  message text NOT NULL,
  class_id text,
  language text NOT NULL,
  status text NOT NULL CHECK (status IN ('resolving', 'clarify', 'executing', 'done', 'failed')),
  clarification_json text,
  error_code text,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (user_id, client_message_id)
);
CREATE INDEX idx_assistant_turns_chat ON public.assistant_turns(user_id, chat_id, created_at);
CREATE TABLE public.assistant_actions (
  id text PRIMARY KEY,
  turn_id text NOT NULL REFERENCES public.assistant_turns(id) ON DELETE CASCADE,
  ordinal bigint NOT NULL,
  intent text NOT NULL,
  params_json text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'unavailable')),
  result_json text,
  error_code text,
  attempts bigint NOT NULL,
  claim_token text,
  heartbeat_at bigint,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  UNIQUE (turn_id, ordinal)
);
