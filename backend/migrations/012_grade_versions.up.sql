ALTER TABLE published_assignments ADD COLUMN rubric_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE assignment_submissions ADD COLUMN draft_version INTEGER NOT NULL DEFAULT 0;

-- Recheck legacy drafts whose stored audit cannot establish the rubric used.
UPDATE assignment_submissions SET ai_score = NULL, ai_feedback = NULL, grading_audit = NULL,
  question_breakdown = NULL, status = 'pending', grading_attempts = 0, grading_started_at = NULL,
  grading_token = NULL, grading_error = 'Rubric changed. Regrading required.'
WHERE released = 0 AND ai_score IS NOT NULL AND EXISTS (
  SELECT 1 FROM published_assignments a WHERE a.id = assignment_submissions.assignment_id AND a.rubric_plan IS NOT NULL
    AND substr(COALESCE(assignment_submissions.grading_audit,''),1,length(a.rubric_plan)+8) <> '{"plan":' || a.rubric_plan
);
