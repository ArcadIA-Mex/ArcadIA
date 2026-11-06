UPDATE assignment_files f SET file_data = d.content_text::jsonb #>> '{file,file_data}'
FROM bulk_grading_documents d WHERE f.bulk_document_id = d.id;
DROP INDEX idx_bulk_matching_jobs;
ALTER TABLE bulk_grading_documents DROP COLUMN transcript;
ALTER TABLE assignment_files DROP COLUMN bulk_document_id;
