CREATE TABLE IF NOT EXISTS assignment_files (
  submission_id TEXT PRIMARY KEY REFERENCES assignment_submissions(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  file_data TEXT NOT NULL
);
