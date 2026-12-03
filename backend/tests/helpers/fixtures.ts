/**
 * Test fixtures — a small, predictable school.
 *
 * Modelled on scripts/seed-test.ts, but built for per-test use: rows are
 * inserted directly with a fixed password hash instead of bcrypt (which costs
 * ~250ms per user), and it seeds the pdf_chunks + toc_items that seed-test.ts
 * omits — POST /api/teacher/quiz rejects with 400 when a subject has no chunks.
 */
import { db, initDB, isInMemoryDB } from '../../src/db/client'
import { __resetRateLimit } from '../../src/middleware/rateLimit'
import { __resetAIState } from '../../src/services/openai'
import { __resetDraftStemCache } from '../../src/routes/teacher'

/**
 * Refuse to touch a real database.
 *
 * resetDatabase() issues unconditional DELETEs. If the preload in bunfig.toml
 * did not run — which happens whenever `bun test` is invoked from outside
 * backend/, since that is where bunfig.toml lives — ARCADIA_DB_PATH is unset and
 * `db` points at DATA_DIR/arcadia.db. Wiping a school's data because of a
 * working-directory mistake is not an acceptable failure mode, so fail loudly
 * before the first DELETE instead.
 */
function assertDisposableDatabase(): void {
  if (isInMemoryDB) return
  throw new Error(
    'Refusing to run: tests are pointed at a real database, not :memory:.\n' +
      'The bunfig.toml preload did not run. Start tests from the backend directory ' +
      '(`cd backend && bun test`) or use `bun run test`.',
  )
}

/** bcrypt hash of 'Test1234!' — precomputed so fixtures stay fast. */
export const TEST_PASSWORD = 'Test1234!'
const TEST_PASSWORD_HASH = '$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewYqkcVFuTHDDLdi'

export const SCHOOL_ID = 'school-test'
export const IDS = {
  admin: 'user-admin',
  teacher1: 'user-teacher1',
  teacher2: 'user-teacher2',
  student1: 'user-student1',
  student2: 'user-student2',
  student3: 'user-student3',
  class1: 'class-7a-saberes',
  class2: 'class-8b-lenguajes',
} as const

export const SUBJECT_1 = 'Saberes y Pensamiento Científico'
export const SUBJECT_2 = 'Lenguajes'

/** Every table the fixtures touch, child-first so foreign keys stay satisfied. */
const TABLES = [
  'hidden_records',
  'feature_usage_events',
  'student_study_items',
  'user_files',
  'lesson_plans',
  'assistant_actions',
  'assistant_turns',
  'assessment_drafts',
  'chat_conversations',
  'google_oauth_transactions',
  'quiz_attempts',
  'assignment_files',
  'assignment_submissions',
  'published_quizzes',
  'published_assignments',
  'bulk_grading_documents',
  'bulk_grading_sessions',
  'prompt_logs',
  'prompt_limits',
  'key_concepts',
  'class_note_files',
  'class_notes',
  'pedagogy_cache',
  'classes',
  'toc_items',
  'pdf_chunks',
  'sessions',
  'invite_codes',
  'users',
  'schools',
]

let schemaReady = false

/** Wipe every row. The schema itself is created once per process. */
export function resetDatabase(): void {
  assertDisposableDatabase()
  if (!schemaReady) {
    initDB()
    schemaReady = true
  }
  db.run('PRAGMA foreign_keys=OFF')
  for (const t of TABLES) {
    try {
      db.run(`DELETE FROM ${t}`)
    } catch {
      // table may not exist in older schemas — nothing to clear
    }
  }
  try {
    db.run(`INSERT INTO pdf_chunks_fts(pdf_chunks_fts) VALUES('rebuild')`)
  } catch {
    // FTS rebuild is best-effort; LIKE search still works without it
  }
  db.run('PRAGMA foreign_keys=ON')
}

function insertUser(
  id: string,
  email: string,
  role: 'admin' | 'docente' | 'estudiante',
  nombre: string,
  grade: number | null,
  groupName: string | null,
): void {
  db.run(
    `INSERT INTO users (id, email, password_hash, nombre, apellido, role, grade, group_name, school_id, school_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'secundaria')`,
    [id, email, TEST_PASSWORD_HASH, nombre, 'Prueba', role, grade, groupName, SCHOOL_ID],
  )
}

/**
 * Seed one school, two teachers, three students and two classes.
 *
 * teacher1 → 7/A "Saberes y Pensamiento Científico" (student1, student2)
 * teacher2 → 8/B "Lenguajes"                        (student3)
 */
export function seedTestData(): void {
  resetDatabase()

  db.run('INSERT INTO schools (id, name, code) VALUES (?, ?, ?)', [
    SCHOOL_ID,
    'Escuela de Prueba',
    'TEST001',
  ])

  insertUser(IDS.admin, 'admin@test.com', 'admin', 'Admin', null, null)
  insertUser(IDS.teacher1, 'teacher1@test.com', 'docente', 'Laura', null, null)
  insertUser(IDS.teacher2, 'teacher2@test.com', 'docente', 'Carlos', null, null)
  insertUser(IDS.student1, 'student1@test.com', 'estudiante', 'Ana', 7, 'A')
  insertUser(IDS.student2, 'student2@test.com', 'estudiante', 'Pedro', 7, 'A')
  insertUser(IDS.student3, 'student3@test.com', 'estudiante', 'Irene', 8, 'B')

  db.run(
    `INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [IDS.class1, IDS.teacher1, SCHOOL_ID, 7, 'A', SUBJECT_1],
  )
  db.run(
    `INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [IDS.class2, IDS.teacher2, SCHOOL_ID, 8, 'B', SUBJECT_2],
  )
}

/**
 * A chunk of book text. `page` feeds the citation shown to students.
 *
 * `skipFtsRebuild` leaves the chunk invisible to full-text search, which forces
 * retrieval down the LIKE fallback. That is not a contrivance: `pdf_chunks_fts`
 * is an external-content table with no sync triggers (EXTRA-05 D9), so any
 * insert outside the import scripts really is FTS-invisible in production.
 */
export function insertChunk(opts: {
  id?: string
  grade: number
  subject: string
  content: string
  bookTitle?: string
  page?: number | null
  skipFtsRebuild?: boolean
}): string {
  const id = opts.id ?? `chunk-${Math.random().toString(36).slice(2, 10)}`
  db.run(
    `INSERT INTO pdf_chunks (id, grade, subject, book_title, file_name, chunk_index, content, page_approx)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      opts.grade,
      opts.subject,
      opts.bookTitle ?? `Libro de ${opts.subject}`,
      'test.pdf',
      0,
      opts.content,
      opts.page ?? 10,
    ],
  )
  if (!opts.skipFtsRebuild) {
    try {
      db.run(`INSERT INTO pdf_chunks_fts(pdf_chunks_fts) VALUES('rebuild')`)
    } catch {
      // best-effort
    }
  }
  return id
}

/** A curriculum unit. The quiz route validates the topic against these. */
export function insertTocItem(opts: {
  grade: number
  subject: string
  unitName: string
  order?: number
  page?: number | null
  pageEnd?: number | null
  discipline?: string | null
  depth?: number
  parentId?: string | null
  isExactScience?: boolean
  bookTitle?: string
  fileName?: string
  id?: string
}): string {
  const id = opts.id ?? `toc-${Math.random().toString(36).slice(2, 10)}`
  db.run(
    `INSERT INTO toc_items (
       id, grade, book_title, file_name, subject, unit_name, page_number, item_order,
       discipline, parent_id, depth, page_end, is_exact_science
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      opts.grade,
      opts.bookTitle ?? `Libro de ${opts.subject}`,
      opts.fileName ?? 'test.json',
      opts.subject,
      opts.unitName,
      opts.page ?? 10,
      opts.order ?? 0,
      opts.discipline ?? null,
      opts.parentId ?? null,
      opts.depth ?? 1,
      opts.pageEnd ?? null,
      opts.isExactScience ? 1 : 0,
    ],
  )
  return id
}

/** Point a chunk at a unit, as the importer's binder would. */
export function bindChunk(chunkId: string, unitId: string, discipline: string | null): void {
  db.run('UPDATE pdf_chunks SET unit_id = ?, discipline = ? WHERE id = ?', [unitId, discipline, chunkId])
}

export const DISCIPLINE_MATH = 'Matemáticas'
export const DISCIPLINE_BIO = 'Biología'

/**
 * Grade-7 "Saberes" content, shaped like the real corpus: ONE campo formativo
 * holding TWO disciplines. That is what makes intra-subject contamination
 * representable — a Matemáticas request must not reach the Biología pages even
 * though both live under the same `subject`.
 */
export function seedCurriculum(): void {
  const mathUnit = insertTocItem({
    grade: 7, subject: SUBJECT_1, unitName: 'Triángulos y ángulos', order: 0,
    page: 40, pageEnd: 46, discipline: DISCIPLINE_MATH, depth: 1, isExactScience: true,
  })
  const fracUnit = insertTocItem({
    grade: 7, subject: SUBJECT_1, unitName: 'Fracciones', order: 1,
    page: 47, pageEnd: 60, discipline: DISCIPLINE_MATH, depth: 1, isExactScience: true,
  })
  // A subsection, so depth > 1 is covered end to end.
  insertTocItem({
    grade: 7, subject: SUBJECT_1, unitName: 'Suma de fracciones', order: 2,
    page: 48, pageEnd: 52, discipline: DISCIPLINE_MATH, depth: 2, parentId: fracUnit,
    isExactScience: true,
  })
  const bioUnit = insertTocItem({
    grade: 7, subject: SUBJECT_1, unitName: 'Ciclos biogeoquímicos', order: 3,
    page: 190, pageEnd: 210, discipline: DISCIPLINE_BIO, depth: 1,
  })

  const mathChunk = insertChunk({
    grade: 7,
    subject: SUBJECT_1,
    page: 45,
    content:
      'Los triangulos tienen tres angulos interiores cuya suma siempre es 180 grados. ' +
      'Un triangulo rectangulo tiene un angulo de 90 grados. Para calcular el angulo ' +
      'faltante se restan los angulos conocidos de 180 grados. La desigualdad del ' +
      'triangulo establece que la suma de dos lados es mayor que el tercero.',
  })
  const fracChunk = insertChunk({
    grade: 7,
    subject: SUBJECT_1,
    page: 48,
    content:
      'Las fracciones representan partes de un entero. Para sumar fracciones con ' +
      'distinto denominador se busca el minimo comun multiplo. Una fraccion propia ' +
      'tiene numerador menor que el denominador.',
  })
  // Biology content under the SAME subject — the contamination the discipline
  // scope exists to prevent. Deliberately shares generic vocabulary.
  const bioChunk = insertChunk({
    grade: 7,
    subject: SUBJECT_1,
    page: 195,
    content:
      'Los ciclos biogeoquimicos describen como circulan los elementos entre los seres ' +
      'vivos y el ambiente. El ciclo del carbono y el ciclo del nitrogeno son ejemplos. ' +
      'La suma de estos procesos mantiene el equilibrio del ecosistema.',
  })

  bindChunk(mathChunk, mathUnit, DISCIPLINE_MATH)
  bindChunk(fracChunk, fracUnit, DISCIPLINE_MATH)
  bindChunk(bioChunk, bioUnit, DISCIPLINE_BIO)
}

/** A private chat file as if it had been uploaded and extracted. Returns its id. */
export function insertUserFile(opts: {
  text: string
  filename?: string
  userId?: string
  schoolId?: string
  role?: 'estudiante' | 'docente' | 'admin'
  status?: 'processing' | 'ready' | 'failed'
}): string {
  const id = `file-${Math.random().toString(36).slice(2, 10)}`
  const status = opts.status ?? 'ready'
  db.run(
    `INSERT INTO user_files (id, client_upload_id, user_id, school_id, owner_role, filename, mime_type, size_bytes,
       sha256, status, error_code, text_content, char_count, heartbeat_at)
     VALUES (?, ?, ?, ?, ?, ?, 'text/plain', ?, ?, ?, ?, ?, ?, unixepoch())`,
    [
      id, `upload-${id}-0000000000`, opts.userId ?? IDS.teacher1, opts.schoolId ?? SCHOOL_ID, opts.role ?? 'docente',
      opts.filename ?? 'material.txt', opts.text.length, `sha-${id}`, status, status === 'failed' ? 'file_unreadable' : null,
      status === 'ready' ? opts.text : null, status === 'ready' ? opts.text.length : 0,
    ],
  )
  return id
}

/** Full per-test reset: data, rate limiter and AI stub. */
export function resetAll(): void {
  seedTestData()
  __resetRateLimit()
  __resetAIState()
  __resetDraftStemCache()
}
