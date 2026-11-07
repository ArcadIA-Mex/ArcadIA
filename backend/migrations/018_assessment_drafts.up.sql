-- Unpublished assessments. Students never read this table; publishing goes through the normal routes.
CREATE TABLE public.assessment_drafts (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  school_id text NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  class_id text NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('tarea', 'asignacion', 'cuestionario', 'examen')),
  title text NOT NULL,
  content_json text NOT NULL,
  revision bigint NOT NULL,
  origin text NOT NULL CHECK (origin IN ('assistant', 'wizard')),
  source_action_id text UNIQUE,
  status text NOT NULL CHECK (status IN ('draft', 'published', 'discarded')),
  published_kind text CHECK (published_kind IN ('assignment', 'quiz')),
  published_id text,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  published_at bigint
);
CREATE INDEX idx_assessment_drafts_teacher ON public.assessment_drafts(teacher_id, school_id, status, updated_at);
