import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import { db, withTransaction, isPostgres } from '../db/runtime'
import { hashPassword } from '../utils/crypto'
import { importAllIndices } from '../scripts/import-indices'
import { bindChunksToUnits } from '../scripts/bind-chunks'

const GRADES = [6, 7, 8, 10, 11, 12]
const SCHOOL = 'arcadia-staging-demo'
export const demoEmail = (role: string, grade?: number) => `${role}${grade ?? ''}@demo.arcadia.invalid`

/** Explicit, repeatable initialization. Existing accounts, passwords and work are preserved. */
export async function setupStaging(password: string) {
  if (password.length < 12) throw new Error('STAGING_DEMO_PASSWORD must contain at least 12 characters.')
  const readBundle = (path: string) => JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'))
  const middle = readBundle(join(import.meta.dir, '../migrations/secundaria-content-2026-08.json.gz'))
  const high = readBundle(join(import.meta.dir, '../../data/hs_chunks.json.gz'))
  const chunks = [...middle.chunks, ...high]
  if (!GRADES.every(grade => chunks.some(row => row.grade === grade && typeof row.content === 'string' && row.content.length))) {
    throw new Error('Bundled textbook content is missing a supported grade.')
  }
  const hash = await hashPassword(password)
  await withTransaction(async () => {
    if (isPostgres) await db.query('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))').get('staging-setup')
    const school = await db.query('SELECT id FROM schools WHERE code = ? OR id = ?').all('ARCADIA-STAGING-DEMO', SCHOOL) as Array<{ id: string }>
    if (school.some(row => row.id !== SCHOOL)) throw new Error('Demo school code belongs to another school.')
    await db.run('INSERT INTO schools (id, name, code) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING', [SCHOOL, 'ArcadIA — Demostración', 'ARCADIA-STAGING-DEMO'])
    const adminId = `${SCHOOL}-admin`
    async function account(role: string, grade?: number) {
      const id = `${SCHOOL}-${role}${grade ?? ''}`
      const email = demoEmail(role, grade)
      const existing = await db.query('SELECT id, email, school_id, role, grade, group_name FROM users WHERE email = ? OR id = ?').all(email, id) as any[]
      if (existing.some(u => u.id !== id || u.email !== email || u.school_id !== SCHOOL || u.role !== role || (u.grade ?? null) !== (grade ?? null) || (u.group_name ?? null) !== (grade ? 'A' : null))) {
        throw new Error('Demo account conflicts with existing data; no accounts changed.')
      }
      await db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, grade, group_name, school_id, school_type, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
        [id, email, hash, role === 'admin' ? 'Admin' : role === 'docente' ? 'Docente' : 'Estudiante', `Demo ${grade ?? ''}`.trim(), role, grade ?? null, grade ? 'A' : null, SCHOOL, (grade ?? 0) >= 10 ? 'preparatoria' : 'secundaria', adminId])
      return id
    }
    await account('admin')
    for (const grade of GRADES) {
      const teacher = await account('docente', grade)
      await account('estudiante', grade)
      const subject = grade < 10 ? 'Saberes y Pensamiento Científico' : 'Matemáticas'
      const id = `${SCHOOL}-class-${grade}`
      const existing = await db.query('SELECT teacher_id, school_id, grade, group_name, subject FROM classes WHERE id = ?').get(id) as any
      if (existing && (existing.teacher_id !== teacher || existing.school_id !== SCHOOL || existing.grade !== grade || existing.group_name !== 'A' || existing.subject !== subject)) throw new Error('Demo class conflicts with existing data.')
      await db.run(`INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject)
        VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`, [id, teacher, SCHOOL, grade, 'A', subject])
    }
    // Reimport only grades with no index rows: never replace a populated curriculum.
    const missing: number[] = []
    for (const grade of GRADES) {
      const row = await db.query('SELECT COUNT(*) AS count FROM toc_items WHERE grade = ?').get(grade) as any
      if (!row.count) missing.push(grade)
    }
    if (missing.length) await importAllIndices(missing)
    for (let offset = 0; offset < chunks.length; offset += 200) {
      const batch = chunks.slice(offset, offset + 200)
      await db.run(`INSERT INTO pdf_chunks (id, grade, subject, book_title, file_name, chunk_index, content, page_approx, school_type)
        VALUES ${batch.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ')} ON CONFLICT(id) DO NOTHING`,
        batch.flatMap(row => [row.id, row.grade, row.subject, row.book_title, row.file_name, row.chunk_index, row.content, row.page_approx ?? null, row.school_type]))
    }
    // Bind only newly imported chunks; retain existing curated bindings.
    await bindChunksToUnits({ onlyUnbound: true })
  })
  return { schoolId: SCHOOL, accounts: [demoEmail('admin'), ...GRADES.flatMap(g => [demoEmail('docente', g), demoEmail('estudiante', g)])],
    content: await db.query('SELECT grade, COUNT(*) AS count FROM pdf_chunks GROUP BY grade ORDER BY grade').all() }
}
