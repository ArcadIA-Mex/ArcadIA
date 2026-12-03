/**
 * Test seed — clears all data and rebuilds the DB with three teachers,
 * one per secundaria grade, plus students and activity logs.
 *
 * Run: bun run seed:test
 *
 * Accounts created:
 *   admin@test.com        / Test1234!   (admin)
 *   teacher0@test.com     / Test1234!   (docente — Grade 6 Grupo A)
 *   teacher1@test.com     / Test1234!   (docente — Grade 7 Grupo A)
 *   teacher2@test.com     / Test1234!   (docente — Grade 8 Grupo B)
 *   student0@test.com     / Test1234!   (estudiante — Grade 6 Grupo A — Sofía Ramírez)
 *   student1@test.com     / Test1234!   (estudiante — Grade 7 Grupo A — Ana López)
 *   student2@test.com     / Test1234!   (estudiante — Grade 7 Grupo A — Pedro Ruiz)
 *   student3@test.com     / Test1234!   (estudiante — Grade 8 Grupo B — Irene Torres)
 *   student4@test.com     / Test1234!   (estudiante — Grade 8 Grupo B — Marco Silva)
 */

import { db, initDB } from '../db/client'
import { hashPassword } from '../utils/crypto'
import { newId } from '../utils/id'

function id() { return newId() }

async function main() {
  initDB()

  // Wipe all existing data (order matters due to foreign keys)
  db.run('DELETE FROM hidden_records')
  db.run('DELETE FROM bulk_grading_documents')
  db.run('DELETE FROM bulk_grading_sessions')
  db.run('DELETE FROM assignment_submissions')
  db.run('DELETE FROM published_assignments')
  db.run('DELETE FROM quiz_attempts')
  db.run('DELETE FROM published_quizzes')
  db.run('DELETE FROM class_note_files')
  db.run('DELETE FROM class_notes')
  db.run('DELETE FROM prompt_logs')
  db.run('DELETE FROM prompt_limits')
  db.run('DELETE FROM key_concepts')
  db.run('DELETE FROM classes')
  db.run('DELETE FROM sessions')
  db.run('DELETE FROM invite_codes')
  db.run('DELETE FROM toc_items')
  db.run('DELETE FROM pdf_chunks')
  db.run('DELETE FROM users')
  db.run('DELETE FROM schools')
  db.run(`INSERT INTO pdf_chunks_fts(pdf_chunks_fts) VALUES('rebuild')`)
  console.log('🗑️  Cleared existing data\n')

  const pw = await hashPassword('Test1234!')

  // ── School ──────────────────────────────────────────────────────
  const schoolId = id()
  db.run(`INSERT INTO schools (id, name, code) VALUES (?, ?, ?)`,
    [schoolId, 'Escuela de Prueba', 'TEST001'])

  // ── Admin ────────────────────────────────────────────────────────
  const adminId = id()
  db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, school_id, created_by)
    VALUES (?, ?, ?, 'Admin', 'Principal', 'admin', ?, ?)`,
    [adminId, 'admin@test.com', pw, schoolId, adminId])

  // ── Teachers ─────────────────────────────────────────────────────
  const t0Id = id()
  db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, school_id, created_by)
    VALUES (?, ?, ?, 'Mónica', 'Flores', 'docente', ?, ?)`,
    [t0Id, 'teacher0@test.com', pw, schoolId, adminId])

  const t1Id = id()
  db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, school_id, created_by)
    VALUES (?, ?, ?, 'Laura', 'García', 'docente', ?, ?)`,
    [t1Id, 'teacher1@test.com', pw, schoolId, adminId])

  const t2Id = id()
  db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, school_id, created_by)
    VALUES (?, ?, ?, 'Carlos', 'Méndez', 'docente', ?, ?)`,
    [t2Id, 'teacher2@test.com', pw, schoolId, adminId])

  // ── Classes ───────────────────────────────────────────────────────
  // Teacher 0 → Grade 6, Group A only. student0 below shares this class by
  // matching the same school, grade, and group (the enrollment model used by
  // the backend).
  const class0Id = id()
  db.run(`INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject)
    VALUES (?, ?, ?, 6, 'A', 'Saberes y Pensamiento Científico')`,
    [class0Id, t0Id, schoolId])

  // Teacher 1 → Grade 7, Group A (also given a grade-10 Matemáticas class below:
  // secundaria grades 6-8 have zero ingested pdf_chunks in this local DB, only
  // toc_items — real content only exists for HS/prepa grades 10-12, so AI
  // generation can only be exercised end-to-end via a prepa class).
  const class1Id = id()
  db.run(`INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject)
    VALUES (?, ?, ?, 7, 'A', 'Saberes y Pensamiento Científico')`,
    [class1Id, t1Id, schoolId])

  // Teacher 2 → Grade 8, Group B only (teacher1 has NO access here)
  const class2Id = id()
  db.run(`INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject)
    VALUES (?, ?, ?, 8, 'B', 'Lenguajes')`,
    [class2Id, t2Id, schoolId])

  // Teacher 1 also teaches Cuarto Prepa (grade 10) Matemáticas — real
  // ingested book content, unlike the secundaria classes above.
  const classPrepaId = id()
  db.run(`INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject)
    VALUES (?, ?, ?, 10, 'A', 'Matemáticas')`,
    [classPrepaId, t1Id, schoolId])

  // ── Students ──────────────────────────────────────────────────────
  const s0Id = id()
  db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, grade, group_name, school_id, created_by)
    VALUES (?, ?, ?, 'Sofía', 'Ramírez', 'estudiante', 6, 'A', ?, ?)`,
    [s0Id, 'student0@test.com', pw, schoolId, adminId])

  const s1Id = id()
  db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, grade, group_name, school_id, created_by)
    VALUES (?, ?, ?, 'Ana', 'López', 'estudiante', 7, 'A', ?, ?)`,
    [s1Id, 'student1@test.com', pw, schoolId, adminId])

  const s2Id = id()
  db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, grade, group_name, school_id, created_by)
    VALUES (?, ?, ?, 'Pedro', 'Ruiz', 'estudiante', 7, 'A', ?, ?)`,
    [s2Id, 'student2@test.com', pw, schoolId, adminId])

  const s3Id = id()
  db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, grade, group_name, school_id, created_by)
    VALUES (?, ?, ?, 'Irene', 'Torres', 'estudiante', 8, 'B', ?, ?)`,
    [s3Id, 'student3@test.com', pw, schoolId, adminId])

  const s4Id = id()
  db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, grade, group_name, school_id, created_by)
    VALUES (?, ?, ?, 'Marco', 'Silva', 'estudiante', 8, 'B', ?, ?)`,
    [s4Id, 'student4@test.com', pw, schoolId, adminId])

  // Grade 10 (Cuarto Prepa) student, in teacher1's Matemáticas class — the
  // only class with real ingested book content, needed to test AI generation
  // (quiz/assignment) end-to-end.
  const s5Id = id()
  db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, grade, group_name, school_id, created_by, school_type)
    VALUES (?, ?, ?, 'Diego', 'Torres', 'estudiante', 10, 'A', ?, ?, 'preparatoria')`,
    [s5Id, 'student5@test.com', pw, schoolId, adminId])

  // ── Prompt logs (simulated activity) ─────────────────────────────
  const now = Math.floor(Date.now() / 1000)
  const logs = [
    { userId: s0Id, agent: 'explica', subject: 'Saberes y Pensamiento Científico', prompt: 'Explica qué son los números primos', grade: 6, group: 'A' },
    { userId: s1Id, agent: 'resumia', subject: 'Saberes y Pensamiento Científico', prompt: 'Resume la unidad: Propiedades de los exponentes', grade: 7, group: 'A' },
    { userId: s1Id, agent: 'explica', subject: 'Saberes y Pensamiento Científico', prompt: 'Explica la proporcionalidad inversa', grade: 7, group: 'A' },
    { userId: s2Id, agent: 'busca',   subject: 'Saberes y Pensamiento Científico', prompt: '¿Cuándo ocurrió la Revolución Mexicana?', grade: 7, group: 'A' },
    { userId: s3Id, agent: 'resumia', subject: 'Lenguajes', prompt: 'Resume la unidad: Fotografía contemporánea', grade: 8, group: 'B' },
    { userId: s4Id, agent: 'explica', subject: 'Lenguajes', prompt: 'Explica qué es la metáfora', grade: 8, group: 'B' },
  ]

  const insertLog = db.prepare(`
    INSERT INTO prompt_logs (id, user_id, school_id, grade, group_name, agent, subject, prompt, response_preview, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  for (let i = 0; i < logs.length; i++) {
    const l = logs[i]
    insertLog.run(id(), l.userId, schoolId, l.grade, l.group, l.agent, l.subject, l.prompt, 'Vista previa...', now - i * 300)
  }

  // ── Summary ───────────────────────────────────────────────────────
  console.log('✅ Test database ready\n')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('  All passwords: Test1234!')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('  admin@test.com       → Admin')
  console.log('  teacher0@test.com    → Docente  | Grade 6 Grupo A')
  console.log('  teacher1@test.com    → Docente  | Grade 7 Grupo A')
  console.log('  teacher2@test.com    → Docente  | Grade 8 Grupo B')
  console.log('  student0@test.com    → Grade 6 Grupo A (Sofía Ramírez)')
  console.log('  student1@test.com    → Grade 7 Grupo A (Ana López)')
  console.log('  student2@test.com    → Grade 7 Grupo A (Pedro Ruiz)')
  console.log('  student3@test.com    → Grade 8 Grupo B (Irene Torres)')
  console.log('  student4@test.com    → Grade 8 Grupo B (Marco Silva)')
  console.log('  student5@test.com    → Grade 10 Grupo A / Matemáticas (Diego Torres) — real book content')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('\n🧪 What to verify:')
  console.log('  • Login as teacher0 → Monitor shows ONLY Grade 6 Grupo A')
  console.log('  • Login as teacher1 → Monitor shows ONLY Grade 7 Grupo A')
  console.log('  • Login as teacher2 → Monitor shows ONLY Grade 8 Grupo B')
  console.log('  • teacher1 must NOT see Irene or Marco')
  console.log('  • teacher2 must NOT see Ana or Pedro\n')
}

main().catch(err => { console.error(err); process.exit(1) })
