-- 012 created these as integer. Every other integer column is bigint, matching SQLite's 64-bit INTEGER.
ALTER TABLE published_assignments ALTER COLUMN rubric_version TYPE bigint;
ALTER TABLE assignment_submissions ALTER COLUMN draft_version TYPE bigint;
