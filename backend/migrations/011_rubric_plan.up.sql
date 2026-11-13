ALTER TABLE published_assignments ADD COLUMN rubric_plan text;
ALTER TABLE assignment_submissions ADD COLUMN grading_audit text;
ALTER TABLE bulk_grading_documents ADD COLUMN grading_audit text;
