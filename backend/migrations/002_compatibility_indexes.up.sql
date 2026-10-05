-- Source: docs/POSTGRES_SCHEMA.md sections 4–5.
CREATE INDEX idx_prompt_logs_user ON public.prompt_logs(user_id, created_at);
CREATE INDEX idx_prompt_logs_school ON public.prompt_logs(school_id, created_at);
CREATE INDEX idx_prompt_logs_agent ON public.prompt_logs(agent, created_at);
CREATE INDEX idx_users_school ON public.users(school_id, role);
CREATE INDEX idx_pdf_chunks_grade ON public.pdf_chunks(grade, subject);
CREATE INDEX idx_toc_items ON public.toc_items(grade, subject);
CREATE INDEX idx_published_quizzes_class ON public.published_quizzes(school_id, grade, group_name, subject);
CREATE INDEX idx_published_assignments_class ON public.published_assignments(school_id, grade, group_name, subject);
CREATE INDEX idx_bulk_sessions_teacher ON public.bulk_grading_sessions(teacher_id, created_at DESC);
CREATE INDEX idx_bulk_docs_session ON public.bulk_grading_documents(session_id, status);
CREATE INDEX idx_toc_items_discipline ON public.toc_items(grade, subject, discipline);
CREATE INDEX idx_toc_items_parent ON public.toc_items(parent_id);
CREATE INDEX idx_pdf_chunks_discipline ON public.pdf_chunks(grade, subject, discipline);
CREATE INDEX idx_pdf_chunks_unit ON public.pdf_chunks(unit_id);

CREATE INDEX idx_pdf_chunks_search ON public.pdf_chunks USING GIN (
  to_tsvector('spanish'::regconfig,
    content || ' ' || subject || ' ' || book_title)
);
