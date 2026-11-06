type Row = {
  grading_error?:string|null; released:number; status:string; ai_score:number|null; score:number|null; grading_method:string|null;
  grading_token:string|null; grading_attempts:number; draft_version:number; filename:string|null;
}

export function gradingState(assignment:{assignment_type:string;rubric:string|null;rubric_version:number}, s:Row) {
  const eligible = assignment.assignment_type === 'upload' && !!assignment.rubric?.trim() && !!s.filename
  const currentDraft = s.ai_score != null && s.draft_version === assignment.rubric_version
  const manualDraft = s.grading_method === 'manual' && s.score != null
  const canRelease = !s.released && s.status === 'graded' && !s.grading_token && (currentDraft || manualDraft)
  const state: 'returned'|'pending'|'grading'|'failed'|'queued' = s.released ? 'returned' : s.status !== 'pending' || !eligible ? 'pending'
    : s.grading_token ? 'grading' : s.grading_attempts >= 3 ? 'failed' : 'queued'
  return {state,reviewRequired:s.grading_error === 'grade_uncertain_ocr',canRetry:eligible && !s.released && s.status === 'pending' && !s.grading_token && !!s.grading_error && s.grading_error !== 'grade_uncertain_ocr',canRelease,canRegrade:eligible && canRelease && currentDraft}
}
