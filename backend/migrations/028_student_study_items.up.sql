-- Student study items: practice quizzes, flashcards and study plans. Private to the student;
-- teachers never read this table.
CREATE TABLE public.student_study_items (
  id text PRIMARY KEY,
  student_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  school_id text NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('practice_quiz','flashcards','study_plan')),
  subject text NOT NULL,
  section_id text,
  title text NOT NULL,
  content_json text NOT NULL,
  revision bigint NOT NULL,
  last_attempt_json text,
  source_action_id text UNIQUE,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);
CREATE INDEX idx_student_study_items_owner ON public.student_study_items(student_id, school_id, updated_at);
