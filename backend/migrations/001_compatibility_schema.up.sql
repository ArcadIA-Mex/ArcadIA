-- Source: docs/POSTGRES_SCHEMA.md sections 1–3. Existing tables only.
-- C collation preserves deterministic, case-sensitive email uniqueness.
CREATE TABLE public.schools (
  id text PRIMARY KEY,
  name text NOT NULL,
  code text UNIQUE NOT NULL,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);

CREATE TABLE public.users (
  id text PRIMARY KEY,
  email text COLLATE "C" UNIQUE NOT NULL,
  password_hash text NOT NULL,
  nombre text NOT NULL,
  apellido text NOT NULL,
  role text CHECK(role IN ('estudiante','docente','admin')) NOT NULL,
  grade bigint CHECK(grade IN (6,7,8,10,11,12) OR grade IS NULL),
  group_name text,
  school_id text NOT NULL REFERENCES public.schools(id),
  school_type text NOT NULL DEFAULT 'secundaria',
  is_active bigint DEFAULT 1,
  created_by text REFERENCES public.users(id),
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  last_login bigint
);

CREATE TABLE public.invite_codes (
  code text PRIMARY KEY,
  role text NOT NULL,
  grade bigint,
  group_name text,
  school_id text NOT NULL REFERENCES public.schools(id),
  created_by text NOT NULL REFERENCES public.users(id),
  used_by text REFERENCES public.users(id),
  used_at bigint,
  expires_at bigint NOT NULL,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);

CREATE TABLE public.sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id),
  refresh_token_hash text NOT NULL,
  expires_at bigint NOT NULL,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);

CREATE TABLE public.pdf_chunks (
  id text PRIMARY KEY,
  grade bigint NOT NULL,
  subject text NOT NULL,
  book_title text NOT NULL,
  file_name text NOT NULL,
  chunk_index bigint NOT NULL,
  content text NOT NULL,
  page_approx bigint,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  school_type text NOT NULL DEFAULT 'secundaria',
  discipline text,
  unit_id text
);

CREATE TABLE public.prompt_logs (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id),
  school_id text NOT NULL REFERENCES public.schools(id),
  grade bigint,
  group_name text,
  agent text NOT NULL CHECK(agent IN ('explica','resumia','destaca','planifica','busca')),
  subject text,
  prompt text NOT NULL,
  response_preview text,
  tokens_used bigint DEFAULT 0,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);

CREATE TABLE public.prompt_limits (
  id text PRIMARY KEY,
  school_id text NOT NULL,
  grade bigint,
  group_name text,
  student_id text REFERENCES public.users(id),
  agent text,
  daily_limit bigint NOT NULL DEFAULT 30,
  busca_daily_limit bigint NOT NULL DEFAULT 10,
  is_enabled bigint DEFAULT 1,
  updated_by text REFERENCES public.users(id),
  updated_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  UNIQUE(school_id, grade, group_name, student_id, agent)
);

CREATE TABLE public.key_concepts (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES public.users(id),
  school_id text NOT NULL REFERENCES public.schools(id),
  grade bigint NOT NULL,
  group_name text,
  subject text NOT NULL,
  concepts text NOT NULL,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  updated_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);

CREATE TABLE public.classes (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES public.users(id),
  school_id text NOT NULL REFERENCES public.schools(id),
  grade bigint NOT NULL,
  group_name text NOT NULL,
  subject text NOT NULL,
  is_active bigint DEFAULT 1,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  day_of_week bigint,
  start_time text,
  end_time text
);

CREATE TABLE public.class_notes (
  id text PRIMARY KEY,
  class_id text NOT NULL,
  teacher_id text NOT NULL,
  note_date text NOT NULL,
  content text DEFAULT '',
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  updated_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  UNIQUE(class_id, teacher_id, note_date)
);

CREATE TABLE public.class_note_files (
  id text PRIMARY KEY,
  note_id text NOT NULL REFERENCES public.class_notes(id) ON DELETE CASCADE,
  class_id text NOT NULL,
  teacher_id text NOT NULL,
  filename text NOT NULL,
  mime_type text,
  file_size bigint,
  file_data text NOT NULL,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);

CREATE TABLE public.toc_items (
  id text PRIMARY KEY,
  grade bigint NOT NULL,
  book_title text NOT NULL,
  file_name text NOT NULL,
  subject text NOT NULL,
  unit_name text NOT NULL,
  page_number bigint,
  item_order bigint NOT NULL DEFAULT 0,
  school_type text NOT NULL DEFAULT 'secundaria',
  discipline text,
  parent_id text,
  depth bigint NOT NULL DEFAULT 0,
  page_end bigint,
  is_exact_science bigint
);

CREATE TABLE public.pedagogy_cache (
  id text PRIMARY KEY,
  teacher_id text NOT NULL,
  school_id text NOT NULL,
  grade_group text NOT NULL,
  analysis_json text NOT NULL,
  prompt_count bigint DEFAULT 0,
  analyzed_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  UNIQUE(teacher_id, grade_group)
);

CREATE TABLE public.published_quizzes (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES public.users(id),
  school_id text NOT NULL REFERENCES public.schools(id),
  class_id text NOT NULL REFERENCES public.classes(id),
  grade bigint NOT NULL,
  group_name text NOT NULL,
  subject text NOT NULL,
  title text NOT NULL,
  questions text NOT NULL,
  quiz_number bigint NOT NULL,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  sources text,
  unit_id text
);

CREATE TABLE public.quiz_attempts (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES public.published_quizzes(id),
  student_id text NOT NULL REFERENCES public.users(id),
  answers text NOT NULL,
  score bigint NOT NULL,
  total bigint NOT NULL,
  submitted_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  UNIQUE(quiz_id, student_id)
);

CREATE TABLE public.published_assignments (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES public.users(id),
  school_id text NOT NULL REFERENCES public.schools(id),
  class_id text NOT NULL REFERENCES public.classes(id),
  grade bigint NOT NULL,
  group_name text NOT NULL,
  subject text NOT NULL,
  title text NOT NULL,
  instructions text NOT NULL,
  due_at bigint,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  assignment_type text NOT NULL DEFAULT 'comprehension',
  questions text,
  max_score bigint NOT NULL DEFAULT 100,
  rubric text,
  assignment_number bigint NOT NULL DEFAULT 1,
  auto_release bigint NOT NULL DEFAULT 0,
  sources text,
  unit_id text
);

CREATE TABLE public.assignment_submissions (
  id text PRIMARY KEY,
  assignment_id text NOT NULL REFERENCES public.published_assignments(id),
  student_id text NOT NULL REFERENCES public.users(id),
  content text NOT NULL,
  score bigint,
  feedback text,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','graded')),
  submitted_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  graded_at bigint,
  ai_score bigint,
  ai_feedback text,
  grading_method text,
  released bigint NOT NULL DEFAULT 0,
  grading_error text,
  grading_attempts bigint NOT NULL DEFAULT 0,
  question_breakdown text,
  UNIQUE(assignment_id, student_id)
);

CREATE TABLE public.bulk_grading_sessions (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES public.users(id),
  assignment_id text REFERENCES public.published_assignments(id),
  title text NOT NULL,
  rubric text NOT NULL,
  max_score bigint NOT NULL DEFAULT 100,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','completed','error')),
  total_docs bigint NOT NULL DEFAULT 0,
  graded_docs bigint NOT NULL DEFAULT 0,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  completed_at bigint
);

CREATE TABLE public.bulk_grading_documents (
  id text PRIMARY KEY,
  session_id text NOT NULL REFERENCES public.bulk_grading_sessions(id) ON DELETE CASCADE,
  filename text NOT NULL,
  student_name text,
  content_text text NOT NULL,
  ai_score double precision,
  ai_feedback text,
  per_question_scores text,
  percentage double precision,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','grading','graded','error')),
  error_message text,
  graded_at bigint,
  created_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  low_confidence bigint NOT NULL DEFAULT 0
);

CREATE TABLE public.schema_meta (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at bigint DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint)
);
