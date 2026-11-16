import { db, withTransaction } from '../db/runtime'
import { hashPassword } from '../utils/crypto'

const SCHOOL = 'arcadia-staging-demo'
const GRADE = 7
const GROUP = 'A'
const SUBJECT = 'Saberes y Pensamiento Científico'
const CLASS_ID = `${SCHOOL}-class-${GRADE}-open`

export const OPEN_ACCOUNTS = [
  { id: `${SCHOOL}-open-admin`, email: 'open@admin.com', role: 'admin', nombre: 'Admin', grade: null },
  { id: `${SCHOOL}-open-docente`, email: 'open@teacher.com', role: 'docente', nombre: 'Docente', grade: GRADE },
  { id: `${SCHOOL}-open-estudiante`, email: 'open@student.com', role: 'estudiante', nombre: 'Estudiante', grade: GRADE },
] as const

/**
 * Adds three shared test accounts (admin, grade 7 teacher, grade 7 student) to the
 * staging demo school, plus a class for the teacher. Repeatable: existing accounts
 * keep their passwords, and any conflicting email or id aborts with no changes.
 * Requires `setup:staging` to have created the demo school first.
 */
export async function seedOpenAccounts(password: string) {
  if (password.length < 8) throw new Error('The open accounts password must contain at least 8 characters.')
  const hash = await hashPassword(password)
  const created: string[] = []
  await withTransaction(async () => {
    const school = await db.query('SELECT id FROM schools WHERE id = ?').get(SCHOOL)
    if (!school) throw new Error('Demo school is missing. Run setup:staging first.')
    for (const account of OPEN_ACCOUNTS) {
      const group = account.grade ? GROUP : null
      const existing = await db.query('SELECT id, email, school_id, role, grade, group_name FROM users WHERE email = ? OR id = ?').all(account.email, account.id) as any[]
      if (existing.some(u => u.id !== account.id || u.email !== account.email || u.school_id !== SCHOOL || u.role !== account.role ||
          (u.grade ?? null) !== account.grade || (u.group_name ?? null) !== group)) {
        throw new Error('Open account conflicts with existing data; no accounts changed.')
      }
      if (existing.length) continue
      await db.run(`INSERT INTO users (id, email, password_hash, nombre, apellido, role, grade, group_name, school_id, school_type, created_by)
        VALUES (?, ?, ?, ?, 'Open', ?, ?, ?, ?, 'secundaria', ?) ON CONFLICT(id) DO NOTHING`,
        [account.id, account.email, hash, account.nombre, account.role, account.grade, group, SCHOOL, `${SCHOOL}-admin`])
      created.push(account.email)
    }
    const teacherId = OPEN_ACCOUNTS[1].id
    const existingClass = await db.query('SELECT teacher_id, school_id, grade, group_name, subject FROM classes WHERE id = ?').get(CLASS_ID) as any
    if (existingClass && (existingClass.teacher_id !== teacherId || existingClass.school_id !== SCHOOL || existingClass.grade !== GRADE ||
        existingClass.group_name !== GROUP || existingClass.subject !== SUBJECT)) {
      throw new Error('Open class conflicts with existing data.')
    }
    await db.run(`INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`, [CLASS_ID, teacherId, SCHOOL, GRADE, GROUP, SUBJECT])
  })
  return { schoolId: SCHOOL, classId: CLASS_ID, accounts: OPEN_ACCOUNTS.map(a => a.email), created }
}
