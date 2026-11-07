-- Teacher lesson plans. Students never read this table.
CREATE TABLE public.lesson_plans (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  school_id text NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  class_id text NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  title text NOT NULL,
  topic text NOT NULL,
  unit_id text,
  minutes bigint NOT NULL CHECK (minutes >= 30 AND minutes <= 120),
  lesson_date text,
  content_json text NOT NULL,
  revision bigint NOT NULL,
  source_action_id text UNIQUE,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);
CREATE INDEX idx_lesson_plans_teacher ON public.lesson_plans(teacher_id, school_id, updated_at);
