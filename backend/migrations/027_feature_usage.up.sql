CREATE TABLE IF NOT EXISTS feature_usage_events (
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role = 'docente'),
  feature TEXT NOT NULL CHECK (feature IN ('assessment_creation','grading_review','grade_release','trends','teaching_analysis','textbook_exercises','assistant','draft_review','lesson_plans','teacher_files','calendar')),
  action TEXT NOT NULL CHECK (action IN ('attempt','view','generated','created','released','refreshed')),
  origin TEXT NOT NULL CHECK (origin IN ('ui','server')),
  created_at BIGINT NOT NULL,
  PRIMARY KEY (school_id, event_id)
);
CREATE INDEX IF NOT EXISTS idx_feature_usage_school_time ON feature_usage_events(school_id, created_at);
CREATE INDEX IF NOT EXISTS idx_feature_usage_expiry ON feature_usage_events(created_at);
