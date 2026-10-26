ALTER TABLE public.assignment_submissions ADD COLUMN extra_credit double precision NOT NULL DEFAULT 0 CHECK (extra_credit >= 0 AND extra_credit <= 100);
ALTER TABLE public.assignment_submissions ADD COLUMN grading_started_at bigint;
ALTER TABLE public.assignment_submissions ADD COLUMN grading_token text;
