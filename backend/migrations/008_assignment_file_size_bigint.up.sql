-- SQLite INTEGER columns are bigint in PostgreSQL (see 001). 004 created this one as integer.
ALTER TABLE public.assignment_files ALTER COLUMN size_bytes TYPE bigint;
