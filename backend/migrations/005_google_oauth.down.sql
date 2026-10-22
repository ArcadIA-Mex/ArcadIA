DROP INDEX IF EXISTS users_google_subject_unique;
ALTER TABLE public.users DROP COLUMN IF EXISTS google_subject;
