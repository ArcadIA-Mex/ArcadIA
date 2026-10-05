-- Preserve fractional scores already accepted by SQLite and the existing API.
-- Refuse integer values that cannot be represented safely as JavaScript numbers.
LOCK TABLE public.published_assignments, public.assignment_submissions,
  public.bulk_grading_sessions IN ACCESS EXCLUSIVE MODE;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.published_assignments WHERE max_score NOT BETWEEN -9007199254740991 AND 9007199254740991) THEN
    RAISE EXCEPTION 'Unsafe integer in published_assignments.max_score; review before converting scores';
  END IF;
  IF EXISTS (SELECT 1 FROM public.assignment_submissions WHERE score NOT BETWEEN -9007199254740991 AND 9007199254740991) THEN
    RAISE EXCEPTION 'Unsafe integer in assignment_submissions.score; review before converting scores';
  END IF;
  IF EXISTS (SELECT 1 FROM public.assignment_submissions WHERE ai_score NOT BETWEEN -9007199254740991 AND 9007199254740991) THEN
    RAISE EXCEPTION 'Unsafe integer in assignment_submissions.ai_score; review before converting scores';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bulk_grading_sessions WHERE max_score NOT BETWEEN -9007199254740991 AND 9007199254740991) THEN
    RAISE EXCEPTION 'Unsafe integer in bulk_grading_sessions.max_score; review before converting scores';
  END IF;
END $$;

ALTER TABLE public.published_assignments ALTER COLUMN max_score TYPE double precision USING max_score::double precision;
ALTER TABLE public.assignment_submissions ALTER COLUMN score TYPE double precision USING score::double precision;
ALTER TABLE public.assignment_submissions ALTER COLUMN ai_score TYPE double precision USING ai_score::double precision;
ALTER TABLE public.bulk_grading_sessions ALTER COLUMN max_score TYPE double precision USING max_score::double precision;
