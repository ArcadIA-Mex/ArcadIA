ALTER TABLE public.users ADD COLUMN IF NOT EXISTS google_subject text;
CREATE UNIQUE INDEX IF NOT EXISTS users_google_subject_unique
  ON public.users (google_subject) WHERE google_subject IS NOT NULL;
