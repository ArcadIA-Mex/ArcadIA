import { Database } from 'bun:sqlite'
import { mkdirSync, renameSync, existsSync } from 'fs'
import { join } from 'path'
import { renumberAllPublishedAssignments } from './sqliteRenumber'
import { env } from '../utils/env'
import { log } from '../utils/logger'

/**
 * Resolve where the SQLite file lives.
 *
 * ARCADIA_DB_PATH takes precedence and accepts ':memory:' so tests can run
 * against a throwaway in-process database. Without it we fall back to the
 * historical DATA_DIR/arcadia.db location, unchanged.
 */
const IN_MEMORY = ':memory:'

function resolveDbPath(): string {
  const explicit = env('ARCADIA_DB_PATH')
  if (explicit) return explicit

  // `bun test` sets NODE_ENV=test. Defaulting to an in-memory database here
  // means a test run can never open — let alone wipe — a real one, even when
  // the bunfig preload is skipped because `bun test` was invoked from outside
  // this directory. Production never sets NODE_ENV=test, so nothing changes there.
  if (process.env.NODE_ENV === 'test') return IN_MEMORY

  // Historical default is the REPO ROOT `data/`, one level above `backend/`.
  // Existing installations keep their database there, so it stays first — but
  // it is outside the package and may not be creatable (read-only checkout,
  // stale shell working directory, permissions). Falling back to `backend/data`
  // beats dying at import time with a raw ENOENT stack trace.
  const repoRootData = join(import.meta.dir, '../../../data')
  const packageData = join(import.meta.dir, '../../data')

  const configured = env('DATA_DIR')
  const candidates = configured ? [configured] : [repoRootData, packageData]

  const failures: string[] = []
  for (const dir of candidates) {
    // Never relocate a database that already exists.
    if (existsSync(join(dir, 'arcadia.db'))) return join(dir, 'arcadia.db')
    try {
      mkdirSync(dir, { recursive: true })
      return join(dir, 'arcadia.db')
    } catch (err) {
      failures.push(`${dir} (${(err as NodeJS.ErrnoException).code ?? 'error'})`)
    }
  }

  throw new Error(
    `[db] No se pudo crear el directorio de datos. Intentos: ${failures.join(', ')}. ` +
      'Define DATA_DIR en backend/.env con una ruta donde el proceso pueda escribir.',
  )
}

if (env('DATABASE_ENGINE') === 'postgres' && env('ARCADIA_DB_PATH') !== ':memory:') {
  throw new Error('This maintenance script uses SQLite. Select DATABASE_ENGINE=sqlite explicitly; it cannot import PostgreSQL data.')
}

const DB_PATH = resolveDbPath()

/**
 * A failed integrity check means the file is unusable, but it is still the
 * school's data — quarantine it under a timestamped name so it can be
 * recovered, and make the event loud. Deleting it here would silently destroy
 * every class, submission and grade on a transient disk error.
 */
function quarantineCorruptDB(path: string): void {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  for (const ext of ['', '-shm', '-wal']) {
    const p = path + ext
    if (!existsSync(p)) continue
    const dest = `${path}.corrupt-${stamp}${ext}`
    try {
      renameSync(p, dest)
      log.error('db.quarantined', { from: p, to: dest })
    } catch (err) {
      log.error('db.quarantine_failed', { path: p, error: err })
      throw err
    }
  }
  log.error('db.started_empty', {
    hint: 'The previous file was preserved (see db.quarantined); restore it before serving traffic if it held real data.',
  })
}

function openDB(): Database {
  if (DB_PATH === IN_MEMORY) return new Database(IN_MEMORY)
  try {
    const d = new Database(DB_PATH, { create: true })
    // quick_check reports problems as rows instead of throwing, so read the result.
    const result = Object.values(d.query('PRAGMA quick_check').get() ?? {})[0]
    if (result !== 'ok') {
      d.close()
      throw new Error(`SQLite quick_check failed: ${String(result)}`)
    }
    return d
  } catch {
    quarantineCorruptDB(DB_PATH)
    return new Database(DB_PATH, { create: true })
  }
}

export const db = openDB()

/** True when running against a throwaway in-process database (tests). */
export const isInMemoryDB = DB_PATH === IN_MEMORY

/**
 * One-off repair for submissions whose grade was computed but never visible.
 *
 * Auto-grading used to write `ai_score`/`ai_feedback` and set `released = 1`,
 * while every read path returned `score`/`feedback`. Those rows render as
 * "pending" to the student and as "published · null/100" to the teacher.
 *
 * Rather than guess that the AI's number was right, we hand them back to the
 * teacher: un-release them so they surface as drafts awaiting review. No row is
 * deleted and no score is overwritten.
 */
function repairInvisibleGrades(): void {
  try {
    const stale = db
      .query(
        `SELECT COUNT(*) AS c FROM assignment_submissions
         WHERE released = 1 AND score IS NULL AND ai_score IS NOT NULL`,
      )
      .get() as { c: number }
    if (stale.c === 0) return

    db.run(
      `UPDATE assignment_submissions
       SET released = 0
       WHERE released = 1 AND score IS NULL AND ai_score IS NOT NULL`,
    )
    // Released with no visible score; moved back to drafts for teacher review.
    log.warn('db.repaired_invisible_grades', { submissions: stale.c })
  } catch (err) {
    log.error('db.repair_invisible_grades_failed', { error: err })
  }
}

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

  db.run(`CREATE TABLE IF NOT EXISTS chat_conversations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    metadata_json TEXT NOT NULL,
    messages_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    context_key TEXT
  )`)
  const chatColumns=db.query('PRAGMA table_info(chat_conversations)').all() as {name:string}[]
  if(!chatColumns.some(column=>column.name==='context_key')) db.run('ALTER TABLE chat_conversations ADD COLUMN context_key TEXT')
  db.run("UPDATE chat_conversations SET context_key = json_extract(metadata_json, '$.contextKey') WHERE context_key IS NULL AND json_valid(metadata_json)")
  db.run('CREATE INDEX IF NOT EXISTS chat_conversations_owner ON chat_conversations(user_id,school_id,updated_at)')
  db.run('CREATE INDEX IF NOT EXISTS chat_conversations_context ON chat_conversations(user_id,school_id,context_key,updated_at)')

  // Private chat uploads. Only the extracted text is kept, never the original bytes.
  db.run(`CREATE TABLE IF NOT EXISTS user_files (
    id TEXT PRIMARY KEY,
    client_upload_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    owner_role TEXT NOT NULL CHECK(owner_role IN ('estudiante','docente','admin')),
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'processing' CHECK(status IN ('processing','ready','failed')),
    error_code TEXT,
    text_content TEXT,
    char_count INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER,
    heartbeat_at INTEGER,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE(user_id, client_upload_id),
    UNIQUE(user_id, sha256)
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

  db.run(`CREATE TABLE IF NOT EXISTS google_oauth_transactions (
    nonce TEXT PRIMARY KEY,
    return_to TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    consumed_at INTEGER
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

  db.run(`CREATE TABLE IF NOT EXISTS assignment_files (
  submission_id TEXT PRIMARY KEY REFERENCES assignment_submissions(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  file_data TEXT NOT NULL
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
    // Opt-in: publish the AI's grade the moment it is produced, skipping review.
    // Defaults to 0 so a teacher always reviews unless they choose otherwise.
    `ALTER TABLE published_assignments ADD COLUMN auto_release INTEGER NOT NULL DEFAULT 0`,
    // Why auto-grading failed, so a provider outage is visible instead of the
    // submission silently sitting as ungraded forever.
    `ALTER TABLE assignment_submissions ADD COLUMN grading_error TEXT`,
    `ALTER TABLE assignment_submissions ADD COLUMN grading_attempts INTEGER NOT NULL DEFAULT 0`,
    // gradeSubmissionWithAI already computes a per-question breakdown (score,
    // max points, feedback per question) — it was thrown away after grading
    // instead of persisted, so neither the teacher's review UI nor the CSV
    // export could ever show it.
    `ALTER TABLE assignment_submissions ADD COLUMN question_breakdown TEXT`,
    `ALTER TABLE assignment_submissions ADD COLUMN extra_credit REAL NOT NULL DEFAULT 0 CHECK (extra_credit >= 0 AND extra_credit <= 100)`,
    `ALTER TABLE assignment_submissions ADD COLUMN grading_started_at INTEGER`,
    `ALTER TABLE assignment_submissions ADD COLUMN grading_token TEXT`,
    `ALTER TABLE users ADD COLUMN google_subject TEXT`,
  ]) {
    try { db.run(col) } catch { /* column already exists */ }
  }


  repairInvisibleGrades()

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
  if (db.query("SELECT 1 FROM pragma_table_info('bulk_grading_documents') WHERE name='grading_audit'").get()) {
    db.run('ALTER TABLE bulk_grading_documents DROP COLUMN grading_audit')
  }

  const hasDocumentLink = db.query("SELECT 1 FROM pragma_table_info('assignment_files') WHERE name='bulk_document_id'").get()
  if (!hasDocumentLink) db.transaction(() => {
    db.run('ALTER TABLE assignment_files ADD COLUMN bulk_document_id TEXT')
    db.run(`UPDATE assignment_files AS f SET file_data = '', bulk_document_id = d.id
      FROM bulk_grading_documents d JOIN bulk_grading_sessions b ON b.id = d.session_id
      JOIN assignment_submissions s ON s.assignment_id = b.assignment_id AND s.student_id = d.student_name
      WHERE d.status = 'graded' AND s.id = f.submission_id AND CASE WHEN json_valid(d.content_text)
        THEN f.filename = json_extract(d.content_text,'$.file.filename')
          AND f.file_data = json_extract(d.content_text,'$.file.file_data') ELSE 0 END`)
  })()
  // Same order as migrations 013 and 016.
  try { db.run('ALTER TABLE bulk_grading_documents ADD COLUMN transcript TEXT') } catch {}
  try { db.run('ALTER TABLE bulk_grading_documents ADD COLUMN heartbeat_at INTEGER') } catch {}
  db.run("CREATE INDEX IF NOT EXISTS idx_bulk_matching_jobs ON bulk_grading_documents(created_at,id) WHERE status IN ('pending','grading')")
  // ── High-school migrations ──────────────────────────────────────────────────
  // Add school_type to pdf_chunks and toc_items if not present
  for (const col of [
    `ALTER TABLE pdf_chunks ADD COLUMN school_type TEXT NOT NULL DEFAULT 'secundaria'`,
    `ALTER TABLE toc_items ADD COLUMN school_type TEXT NOT NULL DEFAULT 'secundaria'`,
  ]) { try { db.run(col) } catch {} }

  // ── Curriculum hierarchy ────────────────────────────────────────────────────
  // A SEP "subject" (campo formativo) is a container holding several academic
  // disciplines: `Saberes y Pensamiento Científico` holds Matemáticas AND
  // Biología; `Nuestro Libro de Proyectos` holds four campos formativos. The
  // index JSONs model this in `book.subjects[].name`, but the importer used to
  // read only `.units` and discard the name — so a Math request retrieved
  // Biología chunks and the subject filter was powerless to stop it.
  //
  // `discipline` restores that axis. `parent_id`/`depth` replace encoding the
  // tree as leading spaces inside `unit_name`, and `page_end` gives each node a
  // page span so chunks can be bound to the unit they actually belong to.
  for (const col of [
    `ALTER TABLE toc_items  ADD COLUMN discipline       TEXT`,
    `ALTER TABLE toc_items  ADD COLUMN parent_id        TEXT`,
    `ALTER TABLE toc_items  ADD COLUMN depth            INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE toc_items  ADD COLUMN page_end         INTEGER`,
    `ALTER TABLE toc_items  ADD COLUMN is_exact_science INTEGER`,
    `ALTER TABLE pdf_chunks ADD COLUMN discipline       TEXT`,
    `ALTER TABLE pdf_chunks ADD COLUMN unit_id          TEXT`,
    // Per-question provenance survives publish (EXTRA-02).
    `ALTER TABLE published_quizzes     ADD COLUMN sources TEXT`,
    `ALTER TABLE published_assignments ADD COLUMN sources TEXT`,
    `ALTER TABLE published_assignments ADD COLUMN unit_id TEXT`,
    `ALTER TABLE published_quizzes     ADD COLUMN unit_id TEXT`,
  ]) { try { db.run(col) } catch {} }

  // Grading workflow columns come after every older column, in Postgres migration order
  // (011, 012, 015), so a fresh SQLite database lists columns the same way as Postgres.
  let addedDraftVersion = false
  for (const col of [
    `ALTER TABLE published_assignments ADD COLUMN rubric_plan TEXT`,
    `ALTER TABLE assignment_submissions ADD COLUMN grading_audit TEXT`,
    `ALTER TABLE published_assignments ADD COLUMN rubric_version INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE assignment_submissions ADD COLUMN draft_version INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE assignment_submissions ADD COLUMN regrade_guidance TEXT`,
  ]) {
    try {
      db.run(col)
      if (col.includes('ADD COLUMN draft_version')) addedDraftVersion = true
    } catch { /* column already exists */ }
  }
  if (addedDraftVersion) db.run(`UPDATE assignment_submissions SET ai_score = NULL, ai_feedback = NULL, grading_audit = NULL,
  question_breakdown = NULL, status = 'pending', grading_attempts = 0, grading_started_at = NULL,
  grading_token = NULL, grading_error = 'Rubric changed. Regrading required.'
WHERE released = 0 AND ai_score IS NOT NULL AND EXISTS (
  SELECT 1 FROM published_assignments a WHERE a.id = assignment_submissions.assignment_id AND a.rubric_plan IS NOT NULL
    AND substr(COALESCE(assignment_submissions.grading_audit,''),1,length(a.rubric_plan)+8) <> '{"plan":' || a.rubric_plan
)`)

  // Unpublished assessments (migration 018). Students never read this table.
  db.run(`CREATE TABLE IF NOT EXISTS assessment_drafts (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('tarea','asignacion','cuestionario','examen')),
    title TEXT NOT NULL,
    content_json TEXT NOT NULL,
    revision INTEGER NOT NULL,
    origin TEXT NOT NULL CHECK(origin IN ('assistant','wizard')),
    source_action_id TEXT UNIQUE,
    status TEXT NOT NULL CHECK(status IN ('draft','published','discarded')),
    published_kind TEXT CHECK(published_kind IN ('assignment','quiz')),
    published_id TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    published_at INTEGER
  )`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_assessment_drafts_teacher ON assessment_drafts(teacher_id, school_id, status, updated_at)`)

  // Assistant turns and their actions (migration 019).
  db.run(`CREATE TABLE IF NOT EXISTS assistant_turns (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('docente','estudiante')),
    chat_id TEXT NOT NULL,
    client_message_id TEXT NOT NULL,
    message TEXT NOT NULL,
    class_id TEXT,
    language TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('resolving','clarify','executing','done','failed')),
    clarification_json TEXT,
    error_code TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    tokens_used INTEGER NOT NULL DEFAULT 0,
    file_ids_json TEXT,
    context_json TEXT,
    UNIQUE (user_id, client_message_id)
  )`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_assistant_turns_chat ON assistant_turns(user_id, chat_id, created_at)`)
  db.run(`CREATE TABLE IF NOT EXISTS assistant_actions (
    id TEXT PRIMARY KEY,
    turn_id TEXT NOT NULL REFERENCES assistant_turns(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL,
    intent TEXT NOT NULL,
    params_json TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending','processing','completed','failed','unavailable')),
    result_json TEXT,
    error_code TEXT,
    attempts INTEGER NOT NULL,
    claim_token TEXT,
    heartbeat_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    tokens_used INTEGER NOT NULL DEFAULT 0,
    UNIQUE (turn_id, ordinal)
  )`)
  // Token tracking (migration 020) for databases created before it.
  for (const table of ['assistant_turns', 'assistant_actions']) {
    try { db.run(`ALTER TABLE ${table} ADD COLUMN tokens_used INTEGER NOT NULL DEFAULT 0`) } catch { /* column already exists */ }
  }
  // Attached files (migration 026) for databases created before it.
  try { db.run('ALTER TABLE assistant_turns ADD COLUMN file_ids_json TEXT') } catch { /* column already exists */ }
  // Student assistant context (migration 029) for databases created before it.
  try { db.run('ALTER TABLE assistant_turns ADD COLUMN context_json TEXT') } catch { /* column already exists */ }

  // Teacher lesson plans (migration 023). Students never read this table.
  db.run(`CREATE TABLE IF NOT EXISTS lesson_plans (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    topic TEXT NOT NULL,
    unit_id TEXT,
    minutes INTEGER NOT NULL CHECK(minutes >= 30 AND minutes <= 120),
    lesson_date TEXT,
    content_json TEXT NOT NULL,
    revision INTEGER NOT NULL,
    source_action_id TEXT UNIQUE,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_lesson_plans_teacher ON lesson_plans(teacher_id, school_id, updated_at)`)

  // Student study items (migration 028). Private to the student; teachers never read this table.
  db.run(`CREATE TABLE IF NOT EXISTS student_study_items (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('practice_quiz','flashcards','study_plan')),
    subject TEXT NOT NULL,
    section_id TEXT,
    title TEXT NOT NULL,
    content_json TEXT NOT NULL,
    revision INTEGER NOT NULL,
    last_attempt_json TEXT,
    source_action_id TEXT UNIQUE,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_student_study_items_owner ON student_study_items(student_id, school_id, updated_at)`)

  // Hidden items (migration 030): what "delete" keeps, one archive row per live row, grouped
  // by hide_id (row_order 0 is the item), until the retention purge. No foreign keys.
  db.run(`CREATE TABLE IF NOT EXISTS hidden_records (
    id TEXT PRIMARY KEY,
    hide_id TEXT NOT NULL,
    entity TEXT NOT NULL,
    record_id TEXT NOT NULL,
    table_name TEXT NOT NULL,
    row_order INTEGER NOT NULL,
    school_id TEXT NOT NULL,
    hidden_by TEXT NOT NULL,
    hidden_at INTEGER NOT NULL,
    row_json TEXT NOT NULL
  )`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_hidden_records_hidden_at ON hidden_records(hidden_at)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_hidden_records_hide ON hidden_records(hide_id, row_order)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_hidden_records_item ON hidden_records(entity, record_id, row_order)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_hidden_records_school ON hidden_records(school_id, row_order, hidden_at)`)

  db.run(`CREATE INDEX IF NOT EXISTS idx_toc_items_discipline  ON toc_items(grade, subject, discipline)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_toc_items_parent      ON toc_items(parent_id)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_pdf_chunks_discipline ON pdf_chunks(grade, subject, discipline)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_pdf_chunks_unit       ON pdf_chunks(unit_id)`)

  // Tracks which structural rebuilds have run, so an existing database picks up
  // a re-import instead of being skipped by the "grade has zero rows" gate.
  // Unix seconds match the existing dual-engine timestamp contract.
  db.run(`CREATE TABLE IF NOT EXISTS feature_usage_events (
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role = 'docente'),
  feature TEXT NOT NULL CHECK (feature IN ('assessment_creation','grading_review','grade_release','trends','teaching_analysis','textbook_exercises','assistant','draft_review','lesson_plans','teacher_files','calendar')),
  action TEXT NOT NULL CHECK (action IN ('attempt','view','generated','created','released','refreshed')),
  origin TEXT NOT NULL CHECK (origin IN ('ui','server')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (school_id, event_id)
)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_feature_usage_school_time ON feature_usage_events(school_id, created_at)`)
  db.run(`CREATE INDEX IF NOT EXISTS idx_feature_usage_expiry ON feature_usage_events(created_at)`)

  db.run(`CREATE TABLE IF NOT EXISTS schema_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER DEFAULT (unixepoch())
  )`)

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
