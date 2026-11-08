-- Tokens each assistant turn (its resolver call) and action spent, for cost tracking.
ALTER TABLE public.assistant_turns ADD COLUMN tokens_used bigint NOT NULL DEFAULT 0;
ALTER TABLE public.assistant_actions ADD COLUMN tokens_used bigint NOT NULL DEFAULT 0;
