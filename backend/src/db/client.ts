import { Database } from 'bun:sqlite'
import { mkdirSync, unlinkSync, existsSync } from 'fs'
import { join } from 'path'
import { renumberAllPublishedAssignments } from '../services/publishedAssignments'

const DATA_DIR = process.env.DATA_DIR ?? join(import.meta.dir, '../../../data')
mkdirSync(DATA_DIR, { recursive: true })

const DB_PATH = join(DATA_DIR, 'arcadia.db')

function openDB(): Database {
  try {
    const d = new Database(DB_PATH, { create: true })
    d.run('PRAGMA integrity_check')
    return d
  } catch {
    console.warn('[db] Database corrupted — removing and starting fresh')
    for (const ext of ['', '-shm', '-wal']) {
      const p = DB_PATH + ext
      if (existsSync(p)) unlinkSync(p)
    }
    return new Database(DB_PATH, { create: true })
  }
}

export const db = openDB()

export function initDB() {
  db.run('PRAGMA journal_mode=WAL')
  db.run('PRAGMA foreign_keys=ON')
  db.run('PRAGMA synchronous=NORMAL')
  db.run('PRAGMA cache_size=10000')
  db.run('PRAGMA temp_store=MEMORY')

  db.run(`CREATE TABLE IF NOT EXISTS schools (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    created_at INTEGER DEFAULT (unixepoch())
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    nombre TEXT NOT NULL,
    apellido TEXT NOT NULL,
    role TEXT CHECK(role IN ('estudiante','docente','admin')) NOT NULL,
    grade INTEGER CHECK(grade IN (6,7,8,10,11,12) OR grade IS NULL),
    group_name TEXT,
    school_id TEXT NOT NULL REFERENCES schools(id),
    school_type TEXT NOT NULL DEFAULT 'secundaria',
    is_active INTEGER DEFAULT 1,
    created_by TEXT REFERENCES users(id),
    created_at INTEGER DEFAULT (unixepoch()),
    last_login INTEGER
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS invite_codes (
    code TEXT PRIMARY KEY,
    role TEXT NOT NULL,
    grade INTEGER,
    group_name TEXT,
    school_id TEXT NOT NULL REFERENCES schools(id),
    created_by TEXT NOT NULL REFERENCES users(id),
    used_by TEXT REFERENCES users(id),
    used_at INTEGER,
    expires_at INTEGER NOT NULL,
    created_at INTEGER DEFAULT (unixepoch())
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    refresh_token_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER DEFAULT (unixepoch())
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS pdf_chunks (
    id TEXT PRIMARY KEY,
    grade INTEGER NOT NULL,
    subject TEXT NOT NULL,
    book_title TEXT NOT NULL,
    file_name TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    page_approx INTEGER,
    created_at INTEGER DEFAULT (unixepoch())
  )`)

  db.run(`CREATE VIRTUAL TABLE IF NOT EXISTS pdf_chunks_fts USING fts5(
    content,
    subject,
    book_title,
    content='pdf_chunks',
    content_rowid='rowid'
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS prompt_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    school_id TEXT NOT NULL REFERENCES schools(id),
    grade INTEGER,
    group_name TEXT,
    agent TEXT NOT NULL CHECK(agent IN ('explica','resumia','destaca','planifica','busca')),
    subject TEXT,
    prompt TEXT NOT NULL,
    response_preview TEXT,
    tokens_used INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (unixepoch())
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS prompt_limits (
    id TEXT PRIMARY KEY,
    school_id TEXT NOT NULL,
    grade INTEGER,
    group_name TEXT,
    student_id TEXT REFERENCES users(id),
    agent TEXT,
    daily_limit INTEGER NOT NULL DEFAULT 30,
    busca_daily_limit INTEGER NOT NULL DEFAULT 10,
    is_enabled INTEGER DEFAULT 1,
    updated_by TEXT REFERENCES users(id),
    updated_at INTEGER DEFAULT (unixepoch()),
    UNIQUE(school_id, grade, group_name, student_id, agent)
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS key_concepts (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES users(id),
    school_id TEXT NOT NULL REFERENCES schools(id),
    grade INTEGER NOT NULL,
    group_name TEXT,
    subject TEXT NOT NULL,
    concepts TEXT NOT NULL,
    created_at INTEGER DEFAULT (unixepoch()),
    updated_at INTEGER DEFAULT (unixepoch())
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES users(id),
    school_id TEXT NOT NULL REFERENCES schools(id),
    grade INTEGER NOT NULL,
    group_name TEXT NOT NULL,
    subject TEXT NOT NULL,
    is_active INTEGER DEFAULT 1,
    created_at INTEGER DEFAULT (unixepoch())
  )`)

  // Migrate: add schedule columns if they don't exist yet
  for (const col of [
    'ALTER TABLE classes ADD COLUMN day_of_week INTEGER',
    'ALTER TABLE classes ADD COLUMN start_time TEXT',
    'ALTER TABLE classes ADD COLUMN end_time TEXT',
  ]) { try { db.run(col) } catch {} }

  db.run(`CREATE TABLE IF NOT EXISTS class_notes (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL,
    teacher_id TEXT NOT NULL,
    note_date TEXT NOT NULL,
    content TEXT DEFAULT '',
    created_at INTEGER DEFAULT (unixepoch()),
    updated_at INTEGER DEFAULT (unixepoch()),
    UNIQUE(class_id, teacher_id, note_date)
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS class_note_files (
    id TEXT PRIMARY KEY,
    note_id TEXT NOT NULL REFERENCES class_notes(id) ON DELETE CASCADE,
    class_id TEXT NOT NULL,
    teacher_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime_type TEXT,
    file_size INTEGER,
    file_data TEXT NOT NULL,
    created_at INTEGER DEFAULT (unixepoch())
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS toc_items (
    id TEXT PRIMARY KEY,
    grade INTEGER NOT NULL,
    book_title TEXT NOT NULL,
    file_name TEXT NOT NULL,
    subject TEXT NOT NULL,
    unit_name TEXT NOT NULL,
    page_number INTEGER,
    item_order INTEGER NOT NULL DEFAULT 0
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS pedagogy_cache (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL,
    school_id TEXT NOT NULL,
    grade_group TEXT NOT NULL,
    analysis_json TEXT NOT NULL,
    prompt_count INTEGER DEFAULT 0,
    analyzed_at INTEGER DEFAULT (unixepoch()),
    UNIQUE(teacher_id, grade_group)
  )`)

  db.run(`CREATE INDEX IF NOT EXISTS idx_prompt_logs_user ON prompt_logs(user_id, created_at)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_prompt_logs_school ON prompt_logs(school_id, created_at)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_prompt_logs_agent ON prompt_logs(agent, created_at)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_users_school ON users(school_id, role)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_pdf_chunks_grade ON pdf_chunks(grade, subject)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_toc_items ON toc_items(grade, subject)`)

  db.run(`CREATE TABLE IF NOT EXISTS published_quizzes (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES users(id),
    school_id TEXT NOT NULL REFERENCES schools(id),
    class_id TEXT NOT NULL REFERENCES classes(id),
    grade INTEGER NOT NULL,
    group_name TEXT NOT NULL,
    subject TEXT NOT NULL,
    title TEXT NOT NULL,
    questions TEXT NOT NULL,
    quiz_number INTEGER NOT NULL,
    created_at INTEGER DEFAULT (unixepoch())
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS quiz_attempts (
    id TEXT PRIMARY KEY,
    quiz_id TEXT NOT NULL REFERENCES published_quizzes(id),
    student_id TEXT NOT NULL REFERENCES users(id),
    answers TEXT NOT NULL,
    score INTEGER NOT NULL,
    total INTEGER NOT NULL,
    submitted_at INTEGER DEFAULT (unixepoch()),
    UNIQUE(quiz_id, student_id)
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS published_assignments (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES users(id),
    school_id TEXT NOT NULL REFERENCES schools(id),
    class_id TEXT NOT NULL REFERENCES classes(id),
    grade INTEGER NOT NULL,
    group_name TEXT NOT NULL,
    subject TEXT NOT NULL,
    title TEXT NOT NULL,
    instructions TEXT NOT NULL,
    due_at INTEGER,
    created_at INTEGER DEFAULT (unixepoch())
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS assignment_submissions (
    id TEXT PRIMARY KEY,
    assignment_id TEXT NOT NULL REFERENCES published_assignments(id),
    student_id TEXT NOT NULL REFERENCES users(id),
    content TEXT NOT NULL,
    score INTEGER,
    feedback TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','graded')),
    submitted_at INTEGER DEFAULT (unixepoch()),
    graded_at INTEGER,
    UNIQUE(assignment_id, student_id)
  )`)

  db.run(`CREATE INDEX IF NOT EXISTS idx_published_quizzes_class ON published_quizzes(school_id, grade, group_name, subject)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_published_assignments_class ON published_assignments(school_id, grade, group_name, subject)`)

  for (const col of [
    `ALTER TABLE published_assignments ADD COLUMN assignment_type TEXT NOT NULL DEFAULT 'comprehension'`,
    `ALTER TABLE published_assignments ADD COLUMN questions TEXT`,
    `ALTER TABLE published_assignments ADD COLUMN max_score INTEGER NOT NULL DEFAULT 100`,
    `ALTER TABLE published_assignments ADD COLUMN rubric TEXT`,
    `ALTER TABLE assignment_submissions ADD COLUMN ai_score INTEGER`,
    `ALTER TABLE assignment_submissions ADD COLUMN ai_feedback TEXT`,
    `ALTER TABLE assignment_submissions ADD COLUMN grading_method TEXT`,
    `ALTER TABLE assignment_submissions ADD COLUMN released INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE published_assignments ADD COLUMN assignment_number INTEGER NOT NULL DEFAULT 1`,
  ]) { try { db.run(col) } catch {} }

  // ── Bulk grading tables ──────────────────────────────────────────────────────
  db.run(`CREATE TABLE IF NOT EXISTS bulk_grading_sessions (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES users(id),
    assignment_id TEXT REFERENCES published_assignments(id),
    title TEXT NOT NULL,
    rubric TEXT NOT NULL,
    max_score INTEGER NOT NULL DEFAULT 100,
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK(status IN ('pending','processing','completed','error')),
    total_docs INTEGER NOT NULL DEFAULT 0,
    graded_docs INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER DEFAULT (unixepoch()),
    completed_at INTEGER
  )`)

  db.run(`CREATE TABLE IF NOT EXISTS bulk_grading_documents (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES bulk_grading_sessions(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    student_name TEXT,
    content_text TEXT NOT NULL,
    ai_score REAL,
    ai_feedback TEXT,
    per_question_scores TEXT,
    percentage REAL,
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK(status IN ('pending','grading','graded','error')),
    error_message TEXT,
    graded_at INTEGER,
    created_at INTEGER DEFAULT (unixepoch())
  )`)

  db.run(`CREATE INDEX IF NOT EXISTS idx_bulk_sessions_teacher
    ON bulk_grading_sessions(teacher_id, created_at DESC)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_bulk_docs_session
    ON bulk_grading_documents(session_id, status)`)

  // Add low_confidence column to bulk_grading_documents (vision transcription flag)
  try { db.run(`ALTER TABLE bulk_grading_documents ADD COLUMN low_confidence INTEGER NOT NULL DEFAULT 0`) } catch {}

  // ── High-school migrations ──────────────────────────────────────────────────
  // Add school_type to pdf_chunks and toc_items if not present
  for (const col of [
    `ALTER TABLE pdf_chunks ADD COLUMN school_type TEXT NOT NULL DEFAULT 'secundaria'`,
    `ALTER TABLE toc_items ADD COLUMN school_type TEXT NOT NULL DEFAULT 'secundaria'`,
  ]) { try { db.run(col) } catch {} }

  // Migrate users table: relax grade constraint (6,7,8 → 6,7,8,10,11,12) + add school_type
  try {
    const tableSql = (db.query(`SELECT sql FROM sqlite_master WHERE type='table' AND name='users'`).get() as any)?.sql ?? ''
    const needsMigration = tableSql.includes('grade IN (6,7,8)') || !tableSql.includes('school_type')
    if (needsMigration) {
      db.run('PRAGMA foreign_keys=OFF')
      db.run(`
        CREATE TABLE users_hs_migration (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          nombre TEXT NOT NULL,
          apellido TEXT NOT NULL,
          role TEXT CHECK(role IN ('estudiante','docente','admin')) NOT NULL,
          grade INTEGER CHECK(grade IN (6,7,8,10,11,12) OR grade IS NULL),
          group_name TEXT,
          school_id TEXT NOT NULL,
          school_type TEXT NOT NULL DEFAULT 'secundaria',
          is_active INTEGER DEFAULT 1,
          created_by TEXT,
          created_at INTEGER DEFAULT (unixepoch()),
          last_login INTEGER
        )`)
      const hasSchoolType = (db.query(`PRAGMA table_info(users)`).all() as any[]).some(c => c.name === 'school_type')
      if (hasSchoolType) {
        db.run(`INSERT INTO users_hs_migration SELECT * FROM users`)
      } else {
        db.run(`INSERT INTO users_hs_migration
          SELECT id,email,password_hash,nombre,apellido,role,grade,group_name,school_id,
                 CASE WHEN grade IN (10,11,12) THEN 'preparatoria' ELSE 'secundaria' END,
                 is_active,created_by,created_at,last_login FROM users`)
      }
      db.run('DROP TABLE users')
      db.run('ALTER TABLE users_hs_migration RENAME TO users')
      db.run('PRAGMA foreign_keys=ON')
      db.run(`CREATE INDEX IF NOT EXISTS idx_users_school ON users(school_id, role)`)
    }
  } catch { try { db.run('PRAGMA foreign_keys=ON') } catch {} }

  renumberAllPublishedAssignments()
}
