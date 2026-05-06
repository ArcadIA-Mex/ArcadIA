/**
 * Import TOC from pre-built JSON index files into toc_items table.
 * All index files use the canonical format: { book: { subjects: [{ name, units: [{ title, page, sections? }] }] } }
 * Usage: bun run src/scripts/import-indices.ts
 */

import { db, initDB } from '../db/client'
import { newId } from '../utils/id'
import { readdirSync, readFileSync, existsSync } from 'fs'
import { join, basename } from 'path'

const INDEX_PATHS: Record<number, string> = {
  6: '/Users/harinisaravanan/Documents/arcadia/six_grade_indices',
  7: '/Users/harinisaravanan/Documents/arcadia/seven_grade_indices',
  8: '/Users/harinisaravanan/Documents/arcadia/eight_grade_indices',
}

const SUBJECT_PATTERNS: Array<{ pattern: RegExp; subject: string }> = [
  { pattern: /recetas|LPM/i, subject: 'Libro Para el Maestro' },
  { pattern: /SEC\d-Multiples|Multiples-lenguajes|múltiples.lenguajes/i, subject: 'Múltiples Lenguajes' },
  { pattern: /Projects.and.Readings|Readings/i, subject: 'Projects and Readings' },
  { pattern: /saberes|pensamiento.cient|SAA/i, subject: 'Saberes y Pensamiento Científico' },
  { pattern: /lenguajes|lenguaje/i, subject: 'Lenguajes' },
  { pattern: /ética|naturaleza|sociedades|etica|-ETA-/i, subject: 'Ética, Naturaleza y Sociedades' },
  { pattern: /proyectos/i, subject: 'Nuestro Libro de Proyectos' },
  { pattern: /humano|comunitario|HUA/i, subject: 'De lo Humano y lo Comunitario' },
]

function detectSubject(filename: string): string {
  for (const { pattern, subject } of SUBJECT_PATTERNS) {
    if (pattern.test(filename)) return subject
  }
  return 'General'
}

interface TocEntry { title: string; page: number | null }

function extractEntries(json: any): TocEntry[] {
  const results: TocEntry[] = []

  if (!json.book?.subjects) return results

  for (const subject of json.book.subjects) {
    if (!Array.isArray(subject.units)) continue
    for (const unit of subject.units) {
      if (!unit.title) continue
      results.push({ title: unit.title.trim(), page: unit.page ?? null })
      if (Array.isArray(unit.sections)) {
        for (const s of unit.sections) {
          if (s.title) results.push({ title: `  ${s.title.trim()}`, page: s.page ?? null })
        }
      }
    }
  }

  return results
}

function importIndexFile(filePath: string, grade: number): number {
  const raw = readFileSync(filePath, 'utf-8')
  let json: any
  try {
    json = JSON.parse(raw)
  } catch {
    throw new Error('JSON inválido o incompleto')
  }

  const filename = basename(filePath)
  const subject = detectSubject(filename)
  const bookTitle = filename.replace(/\.json$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()

  const entries = extractEntries(json)
  if (entries.length === 0) return 0

  db.run('DELETE FROM toc_items WHERE grade = ? AND subject = ? AND book_title = ?', [grade, subject, bookTitle])

  const insert = db.prepare(`
    INSERT INTO toc_items (id, grade, book_title, file_name, subject, unit_name, page_number, item_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `)

  for (let i = 0; i < entries.length; i++) {
    insert.run(newId(), grade, bookTitle, filename, subject, entries[i].title, entries[i].page ?? null, i)
  }

  return entries.length
}

async function main() {
  console.log('🔧 Inicializando base de datos...')
  initDB()

  // Wipe all existing TOC data to remove any stale OCR-extracted entries
  db.run('DELETE FROM toc_items')

  let totalImported = 0

  for (const [gradeStr, indexPath] of Object.entries(INDEX_PATHS)) {
    const grade = Number(gradeStr)
    if (!existsSync(indexPath)) {
      console.log(`⏭️  Grado ${grade}: carpeta no encontrada`)
      continue
    }

    const files = readdirSync(indexPath).filter(f => f.endsWith('.json'))
    if (files.length === 0) { console.log(`⏭️  Grado ${grade}: sin JSON`); continue }

    console.log(`\n📂 Grado ${grade}`)
    for (const file of files) {
      try {
        const count = importIndexFile(join(indexPath, file), grade)
        const subject = detectSubject(file)
        console.log(`   ✅ ${file.slice(0, 52).padEnd(52)} → ${subject} · ${count} entradas`)
        totalImported += count
      } catch (err: any) {
        console.log(`   ❌ ${file.slice(0, 52)}: ${err.message?.slice(0, 50)}`)
      }
    }
  }

  console.log(`\n✨ Total: ${totalImported} entradas importadas`)
  const stats = db.query('SELECT grade, subject, COUNT(*) as cnt FROM toc_items GROUP BY grade, subject ORDER BY grade, subject').all() as any[]
  for (const s of stats) console.log(`   Grado ${s.grade} · ${s.subject}: ${s.cnt} entradas`)
}

main().catch(err => { console.error(err); process.exit(1) })
