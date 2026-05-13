import { Database } from 'bun:sqlite'
import { mkdirSync, unlinkSync, existsSync } from 'fs'
import { join } from 'path'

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
    grade INTEGER CHECK(grade IN (6,7,8) OR grade IS NULL),
    group_name TEXT,
    school_id TEXT NOT NULL REFERENCES schools(id),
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
}
