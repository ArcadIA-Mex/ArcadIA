/**
 * Seed Script — creates the first admin account and school.
 * Run once: bun run seed
 */

import { db, initDB } from '../db/client'
import { hashPassword } from '../utils/crypto'
import { newId } from '../utils/id'

async function main() {
  initDB()

  const existingSchool = db.query('SELECT id FROM schools LIMIT 1').get()
  if (existingSchool) {
    console.log('ℹ️  La base de datos ya tiene datos. Seed omitido.')
    console.log('   Para resetear: elimina data/arcadia.db y corre seed de nuevo.')
    process.exit(0)
  }

  const schoolId = newId()
  const adminId = newId()

  const schoolName = process.env.SCHOOL_NAME || 'Mi Escuela Secundaria'
  const schoolCode = process.env.SCHOOL_CODE || 'ESCUELA001'
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@escuela.edu.mx'
  const adminPassword = process.env.ADMIN_PASSWORD
  if (!adminPassword || adminPassword.length < 12) {
    throw new Error('Set ADMIN_PASSWORD to a unique password of at least 12 characters before running seed.')
  }
  const adminNombre = process.env.ADMIN_NOMBRE || 'Administrador'
  const adminApellido = process.env.ADMIN_APELLIDO || 'Principal'

  db.run('INSERT INTO schools (id, name, code) VALUES (?, ?, ?)',
    [schoolId, schoolName, schoolCode])

  const hash = await hashPassword(adminPassword)
  db.run(`
    INSERT INTO users (id, email, password_hash, nombre, apellido, role, school_id, created_by)
    VALUES (?, ?, ?, ?, ?, 'admin', ?, ?)
  `, [adminId, adminEmail.toLowerCase(), hash, adminNombre, adminApellido, schoolId, adminId])

  console.log('✅ Base de datos inicializada correctamente\n')
  console.log('📋 Datos de la escuela:')
  console.log(`   Escuela: ${schoolName}`)
  console.log(`   Código:  ${schoolCode}`)
  console.log('')
  console.log('👤 Cuenta de administrador:')
  console.log(`   Email:      ${adminEmail}`)
  console.log('   Password:   set from ADMIN_PASSWORD (not displayed)')
  console.log('')
  console.log('Próximos pasos:')
  console.log('  1. Inicia el servidor: bun run dev')
  console.log('  2. Ingesta los PDFs:  bun run ingest')
  console.log('  3. Accede en el navegador y crea cuentas de docentes y alumnos')
}

main().catch(err => { console.error(err); process.exit(1) })
