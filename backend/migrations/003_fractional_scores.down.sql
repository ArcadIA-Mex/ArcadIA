-- A rollback must never round fractional grades or overflow bigint.
LOCK TABLE public.published_assignments, public.assignment_submissions,
  public.bulk_grading_sessions IN ACCESS EXCLUSIVE MODE;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.published_assignments WHERE max_score IS NOT NULL AND
    (max_score::text IN ('NaN', 'Infinity', '-Infinity') OR max_score <> trunc(max_score)
     OR max_score::numeric NOT BETWEEN -9223372036854775808 AND 9223372036854775807)) THEN
    RAISE EXCEPTION 'Cannot restore integer published_assignments.max_score without data loss';
  END IF;
  IF EXISTS (SELECT 1 FROM public.assignment_submissions WHERE score IS NOT NULL AND
    (score::text IN ('NaN', 'Infinity', '-Infinity') OR score <> trunc(score)
     OR score::numeric NOT BETWEEN -9223372036854775808 AND 9223372036854775807)) THEN
    RAISE EXCEPTION 'Cannot restore integer assignment_submissions.score without data loss';
  END IF;
  IF EXISTS (SELECT 1 FROM public.assignment_submissions WHERE ai_score IS NOT NULL AND
    (ai_score::text IN ('NaN', 'Infinity', '-Infinity') OR ai_score <> trunc(ai_score)
     OR ai_score::numeric NOT BETWEEN -9223372036854775808 AND 9223372036854775807)) THEN
    RAISE EXCEPTION 'Cannot restore integer assignment_submissions.ai_score without data loss';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bulk_grading_sessions WHERE max_score IS NOT NULL AND
    (max_score::text IN ('NaN', 'Infinity', '-Infinity') OR max_score <> trunc(max_score)
     OR max_score::numeric NOT BETWEEN -9223372036854775808 AND 9223372036854775807)) THEN
    RAISE EXCEPTION 'Cannot restore integer bulk_grading_sessions.max_score without data loss';
  END IF;
END $$;

ALTER TABLE public.published_assignments ALTER COLUMN max_score TYPE bigint USING max_score::bigint;
ALTER TABLE public.assignment_submissions ALTER COLUMN score TYPE bigint USING score::bigint;
ALTER TABLE public.assignment_submissions ALTER COLUMN ai_score TYPE bigint USING ai_score::bigint;
ALTER TABLE public.bulk_grading_sessions ALTER COLUMN max_score TYPE bigint USING max_score::bigint;
