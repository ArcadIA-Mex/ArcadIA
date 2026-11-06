ALTER TABLE assignment_files ADD COLUMN bulk_document_id TEXT;
ALTER TABLE bulk_grading_documents ADD COLUMN transcript TEXT;
CREATE INDEX idx_bulk_matching_jobs ON bulk_grading_documents(created_at, id) WHERE status IN ('pending','grading');

-- Convert existing matched copies only when the original still contains the same bytes.
DO $$
DECLARE paper record;
DECLARE original jsonb;
BEGIN
  FOR paper IN SELECT d.id, d.content_text, s.id AS submission_id
      FROM bulk_grading_documents d JOIN bulk_grading_sessions b ON b.id = d.session_id
      JOIN assignment_submissions s ON s.assignment_id = b.assignment_id AND s.student_id = d.student_name
      WHERE d.status = 'graded'
  LOOP
    BEGIN
      original := paper.content_text::jsonb -> 'file';
    EXCEPTION WHEN data_exception THEN CONTINUE;
    END;
    UPDATE assignment_files SET file_data = '', bulk_document_id = paper.id
      WHERE submission_id = paper.submission_id AND bulk_document_id IS NULL
        AND filename = original->>'filename' AND file_data = original->>'file_data';
  END LOOP;
END $$;
